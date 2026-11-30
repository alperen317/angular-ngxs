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

export interface ShipmentsListResponse {
  readonly items: readonly Shipment[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}

export interface ShipmentsListQuery {
  readonly status?: ShipmentStatus;
  readonly query?: string;
  readonly page: number;
  readonly pageSize: number;
}
