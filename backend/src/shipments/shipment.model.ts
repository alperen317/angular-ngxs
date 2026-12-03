export const shipmentStatuses = {
  PREPARING: 'PREPARING',
  IN_TRANSIT: 'IN_TRANSIT',
  DELAYED: 'DELAYED',
  DELIVERED: 'DELIVERED',
} as const;

export type ShipmentStatus = (typeof shipmentStatuses)[keyof typeof shipmentStatuses];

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
  readonly archivedAt: string | null;
  readonly history: readonly ShipmentStatusEvent[];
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
  readonly summary: ShipmentSummary;
  readonly warehouses: readonly Warehouse[];
}

export interface Warehouse {
  readonly id: string;
  readonly label: string;
  readonly location: string | null;
  readonly latitude?: number | null;
  readonly longitude?: number | null;
}

export interface ShipmentSummary {
  readonly counts: Readonly<Record<ShipmentStatus, number>>;
  readonly overdue: number;
  readonly overdueByWarehouse: Readonly<Partial<Record<string, number>>>;
  readonly priority: { readonly overdue: number; readonly dueToday: number };
}

export interface ShipmentsListQuery {
  readonly archived?: boolean;
  readonly warehouseId?: string;
  readonly deliveryFrom?: string;
  readonly deliveryTo?: string;
  readonly overdue?: boolean;
  readonly dueToday?: boolean;
  readonly status?: ShipmentStatus;
  readonly query?: string;
  readonly page: number;
  readonly pageSize: number;
}
