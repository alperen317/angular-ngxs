import { Injectable } from '@nestjs/common';

import type { Shipment, ShipmentsListQuery, ShipmentsListResponse } from './shipment.model';

const sampleShipments: readonly Shipment[] = [
  {
    id: 'shipment-101',
    trackingNumber: 'SHP-2101',
    originWarehouseId: 'warehouse-1',
    destinationCity: 'Ankara',
    estimatedDeliveryAt: '2026-12-01T09:00:00Z',
    status: 'IN_TRANSIT',
  },
  {
    id: 'shipment-102',
    trackingNumber: 'SHP-2102',
    originWarehouseId: 'warehouse-1',
    destinationCity: 'Bursa',
    estimatedDeliveryAt: '2026-12-01T12:00:00Z',
    status: 'DELIVERED',
  },
  {
    id: 'shipment-103',
    trackingNumber: 'SHP-2103',
    originWarehouseId: 'warehouse-2',
    destinationCity: 'Izmir',
    estimatedDeliveryAt: '2026-12-02T09:30:00Z',
    status: 'PREPARING',
  },
  {
    id: 'shipment-104',
    trackingNumber: 'SHP-2104',
    originWarehouseId: 'warehouse-2',
    destinationCity: 'Konya',
    estimatedDeliveryAt: '2026-11-30T13:00:00Z',
    status: 'DELAYED',
  },
];

@Injectable()
export class ShipmentsService {
  findById(id: string): Shipment | undefined {
    return sampleShipments.find((shipment) => shipment.id === id);
  }

  list({ status, query, page, pageSize }: ShipmentsListQuery): ShipmentsListResponse {
    const search = query?.trim().toLowerCase() ?? '';
    const matchingShipments = sampleShipments.filter(
      (item) =>
        (status === undefined || item.status === status) &&
        (search === '' ||
          item.trackingNumber.toLowerCase().includes(search) ||
          item.destinationCity.toLowerCase().includes(search)),
    );

    const offset = (page - 1) * pageSize;
    return {
      items: matchingShipments.slice(offset, offset + pageSize),
      total: matchingShipments.length,
      page,
      pageSize,
    };
  }
}
