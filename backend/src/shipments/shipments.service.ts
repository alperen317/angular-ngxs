import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import type { Shipment, ShipmentStatus, ShipmentsListQuery, ShipmentsListResponse } from './shipment.model';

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

const allowedNextStatuses: Readonly<Record<ShipmentStatus, readonly ShipmentStatus[]>> = {
  PREPARING: ['IN_TRANSIT'],
  IN_TRANSIT: ['DELAYED', 'DELIVERED'],
  DELAYED: ['IN_TRANSIT', 'DELIVERED'],
  DELIVERED: [],
};

@Injectable()
export class ShipmentsService {
  private readonly shipments = new Map<string, Shipment>(
    sampleShipments.map((shipment) => [shipment.id, shipment]),
  );

  findById(id: string): Shipment | undefined {
    return this.shipments.get(id);
  }

  updateStatus(id: string, status: ShipmentStatus): Shipment {
    const current = this.findById(id);
    if (!current) {
      throw new NotFoundException('Shipment not found.');
    }
    if (!allowedNextStatuses[current.status].includes(status)) {
      throw new ConflictException(`Cannot change shipment status from ${current.status} to ${status}.`);
    }

    const updated = { ...current, status };
    this.shipments.set(id, updated);
    return updated;
  }

  list({ status, query, page, pageSize }: ShipmentsListQuery): ShipmentsListResponse {
    const search = query?.trim().toLowerCase() ?? '';
    const matchingShipments = Array.from(this.shipments.values()).filter(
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
