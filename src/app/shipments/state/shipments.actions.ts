import { DEFAULT_SHIPMENT_PAGE_SIZE, type Shipment, type ShipmentStatus } from '../shipment.model';

export class AddShipment {
  static readonly type = '[Shipments] Add Shipment';

  constructor(public readonly shipment: Shipment) {}
}

export class SetStatusFilter {
  static readonly type = '[Shipments] Set Status Filter';

  constructor(public readonly status: ShipmentStatus | null) {}
}

export class LoadShipments {
  static readonly type = '[Shipments] Load Shipments';

  constructor(
    public readonly status: ShipmentStatus | null,
    public readonly query = '',
    public readonly page = 1,
    public readonly pageSize = DEFAULT_SHIPMENT_PAGE_SIZE,
  ) {}
}
