import { Injectable } from '@angular/core';
import { State } from '@ngxs/store';

import type { Shipment } from '../shipment.model';

interface ShipmentsStateModel {
  readonly items: readonly Shipment[];
}

@State<ShipmentsStateModel>({
  name: 'shipments',
  defaults: { items: [] },
})
@Injectable()
export class ShipmentsState {}
