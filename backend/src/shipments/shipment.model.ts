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
  readonly archivedAt: string | null;
  readonly history: readonly ShipmentStatusEvent[];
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
  readonly summary: ShipmentSummary;
  readonly warehouses: readonly Warehouse[];
}

export interface Warehouse {
  readonly id: string;
  readonly label: string;
  readonly location: string | null;
}

export interface ShipmentSummary {
  readonly counts: Readonly<Record<ShipmentStatus, number>>;
  readonly overdue: number;
  readonly overdueByWarehouse: Readonly<Partial<Record<string, number>>>;
}

export interface ShipmentsListQuery {
  readonly archived?: boolean;
  readonly warehouseId?: string;
  readonly deliveryFrom?: string;
  readonly deliveryTo?: string;
  readonly overdue?: boolean;
  readonly status?: ShipmentStatus;
  readonly query?: string;
  readonly page: number;
  readonly pageSize: number;
}
