import {
  DEFAULT_SHIPMENT_PAGE_SIZE,
  type CreateShipmentInput,
  type ShipmentDeliveryFilters,
  type ShipmentStatus,
} from '../shipment.model';

export class CreateShipment {
  static readonly type = '[Shipments] Create Shipment';

  constructor(public readonly input: CreateShipmentInput) {}
}

export class ResetShipmentCreation {
  static readonly type = '[Shipments] Reset Shipment Creation';
}

export class CreateShipmentsBatch {
  static readonly type = '[Shipments] Create Shipments Batch';

  constructor(public readonly inputs: readonly CreateShipmentInput[]) {}
}

export class ResetBatchCreation {
  static readonly type = '[Shipments] Reset Batch Creation';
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
    public readonly archived = false,
    public readonly delivery: ShipmentDeliveryFilters = {},
  ) {}
}
