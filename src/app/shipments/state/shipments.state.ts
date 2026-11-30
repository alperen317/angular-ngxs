import { Injectable } from '@angular/core';
import { Selector, State } from '@ngxs/store';

import type { Shipment } from '../shipment.model';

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
}
