import type { ShipmentStatus } from '../shipment.model';

export class LoadShipmentDetail {
  static readonly type = '[Shipment Detail] Load Shipment';

  constructor(public readonly id: string) {}
}

export class UpdateShipmentStatus {
  static readonly type = '[Shipment Detail] Update Shipment Status';

  constructor(
    public readonly id: string,
    public readonly status: ShipmentStatus,
  ) {}
}
