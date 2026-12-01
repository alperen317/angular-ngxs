import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import type {
  Shipment,
  ShipmentDetail,
  ShipmentStatus,
  ShipmentStatusEvent,
  ShipmentsListQuery,
  ShipmentsListResponse,
} from './shipment.model';
import { generateMockShipments } from './mock-shipments.js';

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

interface ShipmentRecord {
  readonly shipment: Shipment;
  readonly history: readonly ShipmentStatusEvent[];
}

@Injectable()
export class ShipmentsService {
  private readonly shipments = new Map<string, ShipmentRecord>(
    generateMockShipments(process.env.MOCK_SHIPMENT_COUNT, sampleShipments).map(
      ({ history, ...shipment }) => [shipment.id, { shipment, history }],
    ),
  );

  findById(id: string): ShipmentDetail | undefined {
    const record = this.shipments.get(id);
    return record ? { ...record.shipment, history: record.history } : undefined;
  }

  updateStatus(id: string, status: ShipmentStatus): ShipmentDetail {
    const current = this.shipments.get(id);
    if (!current) {
      throw new NotFoundException('Shipment not found.');
    }
    const fromStatus = current.shipment.status;
    if (!allowedNextStatuses[fromStatus].includes(status)) {
      throw new ConflictException(`Cannot change shipment status from ${fromStatus} to ${status}.`);
    }

    const shipment = { ...current.shipment, status };
    const event: ShipmentStatusEvent = {
      id: randomUUID(),
      fromStatus,
      toStatus: status,
      changedAt: new Date().toISOString(),
    };
    const history = [...current.history, event];
    this.shipments.set(id, { shipment, history });
    return { ...shipment, history };
  }

  list({ status, query, page, pageSize }: ShipmentsListQuery): ShipmentsListResponse {
    const search = query?.trim().toLowerCase() ?? '';
    const matchingShipments = Array.from(this.shipments.values(), ({ shipment }) => shipment).filter(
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
