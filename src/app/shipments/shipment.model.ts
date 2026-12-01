export type ShipmentStatus = 'PREPARING' | 'IN_TRANSIT' | 'DELAYED' | 'DELIVERED';

export const shipmentStatusLabels: Readonly<Record<ShipmentStatus, string>> = {
  PREPARING: 'Preparing',
  IN_TRANSIT: 'In transit',
  DELAYED: 'Delayed',
  DELIVERED: 'Delivered',
};

export const DEFAULT_SHIPMENT_PAGE_SIZE = 10;

export const shipmentWarehouses = [
  { id: 'warehouse-1', label: 'Warehouse 1' },
  { id: 'warehouse-2', label: 'Warehouse 2' },
] as const;

export function shipmentWarehouseLabel(id: string): string {
  return shipmentWarehouses.find((warehouse) => warehouse.id === id)?.label ?? id;
}

export interface ShipmentDeliveryFilters {
  readonly warehouseId?: string;
  readonly deliveryFrom?: string;
  readonly deliveryTo?: string;
  readonly overdue?: boolean;
}

export function sameShipmentDeliveryFields(a: ShipmentDeliveryFilters, b: ShipmentDeliveryFilters): boolean {
  return a.warehouseId === b.warehouseId && a.deliveryFrom === b.deliveryFrom &&
    a.deliveryTo === b.deliveryTo;
}

export interface Shipment {
  readonly id: string;
  readonly trackingNumber: string;
  readonly originWarehouseId: string;
  readonly destinationCity: string;
  readonly estimatedDeliveryAt: string;
  readonly status: ShipmentStatus;
}

export interface ShipmentStatusEvent {
  readonly id: string;
  readonly fromStatus: ShipmentStatus | null;
  readonly toStatus: ShipmentStatus;
  readonly changedAt: string;
}

export interface ShipmentDetail extends Shipment {
  readonly version: number;
  readonly archivedAt?: string | null;
  readonly history?: readonly ShipmentStatusEvent[];
}

export type CreateShipmentInput = Pick<
  Shipment,
  'originWarehouseId' | 'destinationCity' | 'estimatedDeliveryAt'
>;

export type UpdateShipmentDetailsInput = Partial<CreateShipmentInput>;

export interface ShipmentsListResponse {
  readonly items: readonly Shipment[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly summary?: ShipmentSummary;
}

export interface ShipmentSummary {
  readonly counts: Readonly<Record<ShipmentStatus, number>>;
  readonly overdue: number;
  readonly overdueByWarehouse?: Readonly<Partial<Record<string, number>>>;
}
