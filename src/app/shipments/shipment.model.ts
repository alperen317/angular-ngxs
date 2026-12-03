export type ShipmentStatus = 'PREPARING' | 'IN_TRANSIT' | 'DELAYED' | 'DELIVERED';

export const shipmentStatusLabels: Readonly<Record<ShipmentStatus, string>> = {
  PREPARING: 'Preparing',
  IN_TRANSIT: 'In transit',
  DELAYED: 'Delayed',
  DELIVERED: 'Delivered',
};

export const DEFAULT_SHIPMENT_PAGE_SIZE = 10;

export interface Warehouse {
  readonly id: string;
  readonly label: string;
  readonly location: string | null;
  readonly latitude?: number | null;
  readonly longitude?: number | null;
}

export interface ShipmentDeliveryFilters {
  readonly warehouseId?: string;
  readonly deliveryFrom?: string;
  readonly deliveryTo?: string;
  readonly overdue?: boolean;
  readonly dueToday?: boolean;
}

export function sameShipmentDeliveryFields(a: ShipmentDeliveryFilters, b: ShipmentDeliveryFilters): boolean {
  return a.warehouseId === b.warehouseId && a.deliveryFrom === b.deliveryFrom &&
    a.deliveryTo === b.deliveryTo;
}

export interface Shipment {
  readonly id: string;
  readonly trackingNumber: string;
  readonly originWarehouseId: string;
  readonly originWarehouse?: Warehouse | null;
  readonly destinationCity: string;
  readonly destinationAddress?: string | null;
  readonly destinationLatitude?: number | null;
  readonly destinationLongitude?: number | null;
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
  | 'destinationAddress' | 'destinationLatitude' | 'destinationLongitude'
>;

export type UpdateShipmentDetailsInput = Partial<CreateShipmentInput>;

export interface ShipmentsListResponse {
  readonly items: readonly Shipment[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly summary?: ShipmentSummary;
  readonly warehouses?: readonly Warehouse[];
}

export interface ShipmentSummary {
  readonly counts: Readonly<Record<ShipmentStatus, number>>;
  readonly overdue: number;
  readonly overdueByWarehouse?: Readonly<Partial<Record<string, number>>>;
  readonly priority?: { readonly overdue: number; readonly dueToday: number };
}
