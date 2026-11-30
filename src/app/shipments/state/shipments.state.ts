import { inject, Injectable } from '@angular/core';
import { Action, Selector, State, type StateContext } from '@ngxs/store';
import { type Observable, tap } from 'rxjs';

import { ShipmentsService } from '../data-access/shipments.service';
import type { Shipment, ShipmentStatus, ShipmentsListResponse } from '../shipment.model';
import { AddShipment, LoadShipments, SetStatusFilter } from './shipments.actions';

type LoadStatus = 'idle' | 'loading' | 'success' | 'error';

interface ShipmentsStateModel {
  readonly items: readonly Shipment[];
  readonly total: number;
  readonly selectedStatus: ShipmentStatus | null;
  readonly loadStatus: LoadStatus;
}

@State<ShipmentsStateModel>({
  name: 'shipments',
  defaults: { items: [], total: 0, selectedStatus: null, loadStatus: 'idle' },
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
  static loadStatus(state: ShipmentsStateModel): LoadStatus {
    return state.loadStatus;
  }

  @Selector()
  static visibleItems({ items, selectedStatus }: ShipmentsStateModel): readonly Shipment[] {
    return selectedStatus === null ? items : items.filter(({ status }) => status === selectedStatus);
  }

  @Action(AddShipment)
  addShipment(ctx: StateContext<ShipmentsStateModel>, { shipment }: AddShipment): void {
    const { items } = ctx.getState();
    if (items.some(({ id }) => id === shipment.id)) {
      return;
    }

    ctx.patchState({ items: [...items, shipment] });
  }

  @Action(SetStatusFilter)
  setStatusFilter(ctx: StateContext<ShipmentsStateModel>, { status }: SetStatusFilter): void {
    ctx.patchState({ selectedStatus: status });
  }

  @Action(LoadShipments, { cancelUncompleted: true })
  loadShipments(
    ctx: StateContext<ShipmentsStateModel>,
    { status, query, page, pageSize }: LoadShipments,
  ): Observable<ShipmentsListResponse> {
    ctx.patchState({ loadStatus: 'loading' });
    return this.service.list(status, query, page, pageSize).pipe(
      tap({
        next: ({ items, total }) => ctx.patchState({ items, total, loadStatus: 'success' }),
        error: () => ctx.patchState({ loadStatus: 'error' }),
      }),
    );
  }
}
