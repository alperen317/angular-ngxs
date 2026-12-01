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
import { sampleShipments } from './sample-shipments';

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
