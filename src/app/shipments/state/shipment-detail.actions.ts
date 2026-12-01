import type { ShipmentStatus, UpdateShipmentDetailsInput } from '../shipment.model';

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

export class UpdateShipmentDetails {
  static readonly type = '[Shipment Detail] Update Shipment Details';

  constructor(
    public readonly id: string,
    public readonly changes: UpdateShipmentDetailsInput,
  ) {}
}

export class ResetShipmentDetailsEdit {
  static readonly type = '[Shipment Detail] Reset Shipment Details Edit';

  constructor(public readonly id: string) {}
}

export class SetShipmentArchived {
  static readonly type = '[Shipment Detail] Set Shipment Archived';

  constructor(public readonly id: string, public readonly archived: boolean) {}
}
