import type { Shipment } from './shipment.model';

export const sampleShipments: readonly Omit<Shipment, 'estimatedDeliveryAt'>[] = [
  {
    id: 'shipment-101',
    trackingNumber: 'SHP-2101',
    originWarehouseId: 'warehouse-1',
    destinationCity: 'Ankara',
    status: 'IN_TRANSIT',
  },
  {
    id: 'shipment-102',
    trackingNumber: 'SHP-2102',
    originWarehouseId: 'warehouse-1',
    destinationCity: 'Bursa',
    status: 'DELIVERED',
  },
  {
    id: 'shipment-103',
    trackingNumber: 'SHP-2103',
    originWarehouseId: 'warehouse-2',
    destinationCity: 'Izmir',
    status: 'PREPARING',
  },
  {
    id: 'shipment-104',
    trackingNumber: 'SHP-2104',
    originWarehouseId: 'warehouse-2',
    destinationCity: 'Konya',
    status: 'DELAYED',
  },
];
