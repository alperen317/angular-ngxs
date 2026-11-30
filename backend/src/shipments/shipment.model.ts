export type ShipmentStatus = 'PREPARING' | 'IN_TRANSIT' | 'DELAYED' | 'DELIVERED';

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
}
