import { Injectable } from '@angular/core';
import { Action, Selector, State, type StateContext } from '@ngxs/store';

import type { Shipment, ShipmentStatus } from '../shipment.model';
import { AddShipment, SetStatusFilter } from './shipments.actions';

interface ShipmentsStateModel {
  readonly items: readonly Shipment[];
  readonly selectedStatus: ShipmentStatus | null;
}

@State<ShipmentsStateModel>({
  name: 'shipments',
  defaults: { items: [], selectedStatus: null },
})
@Injectable()
export class ShipmentsState {
  @Selector()
  static items(state: ShipmentsStateModel): readonly Shipment[] {
    return state.items;
  }

  @Selector()
  static selectedStatus(state: ShipmentsStateModel): ShipmentStatus | null {
    return state.selectedStatus;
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
}
