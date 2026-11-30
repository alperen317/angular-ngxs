import { Injectable } from '@angular/core';
import { Action, Selector, State, type StateContext } from '@ngxs/store';

import type { Shipment } from '../shipment.model';
import { AddShipment } from './shipments.actions';

interface ShipmentsStateModel {
  readonly items: readonly Shipment[];
}

@State<ShipmentsStateModel>({
  name: 'shipments',
  defaults: { items: [] },
})
@Injectable()
export class ShipmentsState {
  @Selector()
  static items(state: ShipmentsStateModel): readonly Shipment[] {
    return state.items;
  }

  @Action(AddShipment)
  addShipment(ctx: StateContext<ShipmentsStateModel>, { shipment }: AddShipment): void {
    const { items } = ctx.getState();
    if (items.some(({ id }) => id === shipment.id)) {
      return;
    }

    ctx.patchState({ items: [...items, shipment] });
  }
}
