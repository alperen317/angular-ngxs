import { inject, Injectable } from '@angular/core';
import { Action, Selector, State, type StateContext } from '@ngxs/store';
import { type Observable, tap } from 'rxjs';

import { ShipmentsService } from '../data-access/shipments.service';
import type { Shipment, ShipmentStatus } from '../shipment.model';
import { AddShipment, LoadShipments, SetStatusFilter } from './shipments.actions';

type LoadStatus = 'idle' | 'loading' | 'success' | 'error';

interface ShipmentsStateModel {
  readonly items: readonly Shipment[];
  readonly selectedStatus: ShipmentStatus | null;
  readonly loadStatus: LoadStatus;
}

@State<ShipmentsStateModel>({
  name: 'shipments',
  defaults: { items: [], selectedStatus: null, loadStatus: 'idle' },
})
@Injectable()
export class ShipmentsState {
  private readonly service = inject(ShipmentsService);

  @Selector()
  static items(state: ShipmentsStateModel): readonly Shipment[] {
    return state.items;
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
    { status, query }: LoadShipments,
  ): Observable<readonly Shipment[]> {
    ctx.patchState({ loadStatus: 'loading' });
    return this.service.list(status, query).pipe(
      tap({
        next: (items) => ctx.patchState({ items, loadStatus: 'success' }),
        error: () => ctx.patchState({ loadStatus: 'error' }),
      }),
    );
  }
}
