import { inject, Injectable } from '@angular/core';
import { Action, Selector, State, type StateContext } from '@ngxs/store';
import { type Observable, tap } from 'rxjs';

import { ShipmentsService } from '../data-access/shipments.service';
import type { Shipment, ShipmentDetail, ShipmentStatus, ShipmentsListResponse } from '../shipment.model';
import {
  CreateShipment,
  LoadShipments,
  ResetShipmentCreation,
  SetStatusFilter,
} from './shipments.actions';

type LoadStatus = 'idle' | 'loading' | 'success' | 'error';
type CreationState =
  | { readonly status: 'idle' | 'saving' | 'error' }
  | { readonly status: 'success'; readonly shipment: ShipmentDetail };

interface ShipmentsStateModel {
  readonly items: readonly Shipment[];
  readonly total: number;
  readonly selectedStatus: ShipmentStatus | null;
  readonly archived: boolean;
  readonly loadStatus: LoadStatus;
  readonly creation: CreationState;
}

@State<ShipmentsStateModel>({
  name: 'shipments',
  defaults: {
    items: [],
    total: 0,
    selectedStatus: null,
    archived: false,
    loadStatus: 'idle',
    creation: { status: 'idle' },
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
  static selectedStatus(state: ShipmentsStateModel): ShipmentStatus | null {
    return state.selectedStatus;
  }

  @Selector()
  static archived(state: ShipmentsStateModel): boolean {
    return state.archived;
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

  @Action(SetStatusFilter)
  setStatusFilter(ctx: StateContext<ShipmentsStateModel>, { status }: SetStatusFilter): void {
    ctx.patchState({ selectedStatus: status });
  }

  @Action(LoadShipments, { cancelUncompleted: true })
  loadShipments(
    ctx: StateContext<ShipmentsStateModel>,
    { status, query, page, pageSize, archived }: LoadShipments,
  ): Observable<ShipmentsListResponse> {
    const scopeChanged = ctx.getState().archived !== archived;
    ctx.patchState({
      archived,
      loadStatus: 'loading',
      ...(scopeChanged && { items: [], total: 0 }),
    });
    return this.service.list(status, query, page, pageSize, archived).pipe(
      tap({
        next: ({ items, total }) => ctx.patchState({ items, total, loadStatus: 'success' }),
        error: () => ctx.patchState({ loadStatus: 'error' }),
      }),
    );
  }
}
