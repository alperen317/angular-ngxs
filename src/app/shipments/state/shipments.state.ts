import { inject, Injectable } from '@angular/core';
import { Action, Selector, State, type StateContext } from '@ngxs/store';
import { type Observable, tap } from 'rxjs';

import { ShipmentsService } from '../data-access/shipments.service';
import {
  sameShipmentDeliveryFields,
  shipmentStatusLabels,
  type Shipment,
  type ShipmentDeliveryFilters,
  type ShipmentDetail,
  type ShipmentStatus,
  type ShipmentSummary,
  type ShipmentsListResponse,
} from '../shipment.model';
import {
  CreateShipment,
  CreateShipmentsBatch,
  LoadShipments,
  ResetShipmentCreation,
  ResetBatchCreation,
  SetStatusFilter,
} from './shipments.actions';

type LoadStatus = 'idle' | 'loading' | 'success' | 'error';
type CreationState =
  | { readonly status: 'idle' | 'saving' | 'error' }
  | { readonly status: 'success'; readonly shipment: ShipmentDetail };
type BatchCreationState =
  | { readonly status: 'idle' | 'saving' | 'error' }
  | { readonly status: 'success'; readonly count: number };

interface ShipmentsStateModel {
  readonly items: readonly Shipment[];
  readonly total: number;
  readonly summary: ShipmentSummary | null;
  readonly selectedStatus: ShipmentStatus | null;
  readonly archived: boolean;
  readonly delivery: ShipmentDeliveryFilters;
  readonly loadStatus: LoadStatus;
  readonly creation: CreationState;
  readonly batchCreation: BatchCreationState;
}

@State<ShipmentsStateModel>({
  name: 'shipments',
  defaults: {
    items: [],
    total: 0,
    summary: null,
    selectedStatus: null,
    archived: false,
    delivery: {},
    loadStatus: 'idle',
    creation: { status: 'idle' },
    batchCreation: { status: 'idle' },
  },
})
@Injectable()
export class ShipmentsState {
  private readonly service = inject(ShipmentsService);

  @Selector()
  static items(state: ShipmentsStateModel): readonly Shipment[] {
    return state.items;
  }

  @Selector()
  static total(state: ShipmentsStateModel): number {
    return state.total;
  }

  @Selector()
  static summary(state: ShipmentsStateModel): ShipmentSummary | null {
    return state.summary;
  }

  @Selector([ShipmentsState.summary])
  static operations(summary: ShipmentSummary | null) {
    if (!summary) {
      return null;
    }
    const statuses = Object.keys(shipmentStatusLabels) as ShipmentStatus[];
    const total = statuses.reduce((sum, status) => sum + summary.counts[status], 0);
    return {
      total,
      overdue: summary.overdue,
      rows: statuses.map((status) => ({
        status,
        count: summary.counts[status],
        share: total ? (summary.counts[status] / total) * 100 : 0,
      })),
    };
  }

  @Selector([ShipmentsState.summary])
  static warehouseOverdueCounts(summary: ShipmentSummary | null) {
    return summary?.overdueByWarehouse ?? null;
  }

  @Selector([ShipmentsState.summary, ShipmentsState.deliveryFilters])
  static priorities(summary: ShipmentSummary | null, delivery: ShipmentDeliveryFilters) {
    const active: 'overdue' | 'dueToday' | null =
      delivery.overdue ? 'overdue' : delivery.dueToday ? 'dueToday' : null;
    return {
      counts: summary?.priority ?? null,
      active,
    };
  }

  @Selector()
  static selectedStatus(state: ShipmentsStateModel): ShipmentStatus | null {
    return state.selectedStatus;
  }

  @Selector()
  static archived(state: ShipmentsStateModel): boolean {
    return state.archived;
  }

  @Selector()
  static deliveryFilters(state: ShipmentsStateModel): ShipmentDeliveryFilters {
    return state.delivery;
  }

  @Selector()
  static loadStatus(state: ShipmentsStateModel): LoadStatus {
    return state.loadStatus;
  }

  @Selector()
  static creation(state: ShipmentsStateModel): CreationState {
    return state.creation;
  }

  @Selector()
  static batchCreation(state: ShipmentsStateModel): BatchCreationState {
    return state.batchCreation;
  }

  @Selector()
  static visibleItems({ items, selectedStatus }: ShipmentsStateModel): readonly Shipment[] {
    return selectedStatus === null ? items : items.filter(({ status }) => status === selectedStatus);
  }

  @Action(CreateShipment)
  createShipment(
    ctx: StateContext<ShipmentsStateModel>,
    { input }: CreateShipment,
  ): Observable<ShipmentDetail> | void {
    if (ctx.getState().creation.status === 'saving') {
      return;
    }

    ctx.patchState({ creation: { status: 'saving' } });
    return this.service.create(input).pipe(
      tap({
        next: (shipment) => ctx.patchState({ creation: { status: 'success', shipment } }),
        error: () => ctx.patchState({ creation: { status: 'error' } }),
      }),
    );
  }

  @Action(ResetShipmentCreation)
  resetCreation(ctx: StateContext<ShipmentsStateModel>): void {
    if (ctx.getState().creation.status !== 'saving') {
      ctx.patchState({ creation: { status: 'idle' } });
    }
  }

  @Action(CreateShipmentsBatch)
  createBatch(
    ctx: StateContext<ShipmentsStateModel>, { inputs }: CreateShipmentsBatch,
  ): Observable<readonly ShipmentDetail[]> | void {
    if (ctx.getState().batchCreation.status === 'saving') {
      return;
    }
    ctx.patchState({ batchCreation: { status: 'saving' } });
    return this.service.createBatch(inputs).pipe(tap({
      next: (shipments) => ctx.patchState({ batchCreation: { status: 'success', count: shipments.length } }),
      error: () => ctx.patchState({ batchCreation: { status: 'error' } }),
    }));
  }

  @Action(ResetBatchCreation)
  resetBatchCreation(ctx: StateContext<ShipmentsStateModel>): void {
    if (ctx.getState().batchCreation.status !== 'saving') {
      ctx.patchState({ batchCreation: { status: 'idle' } });
    }
  }

  @Action(SetStatusFilter)
  setStatusFilter(ctx: StateContext<ShipmentsStateModel>, { status }: SetStatusFilter): void {
    ctx.patchState({ selectedStatus: status });
  }

  @Action(LoadShipments, { cancelUncompleted: true })
  loadShipments(
    ctx: StateContext<ShipmentsStateModel>,
    { status, query, page, pageSize, archived, delivery }: LoadShipments,
  ): Observable<ShipmentsListResponse> {
    const previous = ctx.getState();
    const scopeChanged = previous.archived !== archived ||
      !sameShipmentDeliveryFields(previous.delivery, delivery) ||
      !!previous.delivery.overdue !== !!delivery.overdue ||
      !!previous.delivery.dueToday !== !!delivery.dueToday;
    ctx.patchState({
      archived,
      delivery,
      loadStatus: 'loading',
      ...(scopeChanged && { items: [], total: 0 }),
    });
    return this.service.list(status, query, page, pageSize, archived, delivery).pipe(
      tap({
        next: ({ items, total, summary }) =>
          ctx.patchState({ items, total, summary: summary ?? null, loadStatus: 'success' }),
        error: () => ctx.patchState({ loadStatus: 'error' }),
      }),
    );
  }
}
