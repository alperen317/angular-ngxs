export class LoadShipmentDetail {
  static readonly type = '[Shipment Detail] Load Shipment';

  constructor(public readonly id: string) {}
}
