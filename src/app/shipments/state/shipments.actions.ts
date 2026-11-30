import type { Shipment } from '../shipment.model';

export class AddShipment {
  static readonly type = '[Shipments] Add Shipment';

  constructor(public readonly shipment: Shipment) {}
}
