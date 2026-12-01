import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException, type OnModuleDestroy } from '@nestjs/common';

import {
  shipmentStatuses,
  type CreateShipmentInput,
  type Shipment,
  type ShipmentDetail,
  type ShipmentStatus,
  type ShipmentStatusEvent,
  type ShipmentsListQuery,
  type ShipmentsListResponse,
  type UpdateShipmentDetailsInput,
} from './shipment.model';
import { insertShipment, insertStatusEvent, openShipmentDatabase } from './shipment-database';

const allowedNextStatuses: Readonly<Record<ShipmentStatus, readonly ShipmentStatus[]>> = {
  PREPARING: ['IN_TRANSIT'],
  IN_TRANSIT: ['DELAYED', 'DELIVERED'],
  DELAYED: ['IN_TRANSIT', 'DELIVERED'],
  DELIVERED: [],
};

const shipmentColumns = `
  id, tracking_number AS trackingNumber, origin_warehouse_id AS originWarehouseId,
  destination_city AS destinationCity, estimated_delivery_at AS estimatedDeliveryAt, status
`;

const shipmentFilter = `
  WHERE (@status IS NULL OR status = @status)
    AND (@search = '' OR instr(lower(tracking_number), @search) > 0
      OR instr(lower_city(destination_city), @search) > 0)
`;

interface ShipmentFilter {
  readonly status: ShipmentStatus | null;
  readonly search: string;
}

interface ShipmentPage extends ShipmentFilter {
  readonly limit: number;
  readonly offset: bigint;
}

@Injectable()
export class ShipmentsService implements OnModuleDestroy {
  private readonly database = openShipmentDatabase();
  private readonly saveShipment = this.database.prepare<Shipment>(insertShipment);
  private readonly nextPosition = this.database.prepare<[], number>(
    'SELECT coalesce(max(position), 0) + 1 FROM shipments',
  ).pluck();
  private readonly selectShipment = this.database.prepare<[string], Shipment>(
    `SELECT ${shipmentColumns} FROM shipments WHERE id = ?`,
  );
  private readonly selectHistory = this.database.prepare<[string], ShipmentStatusEvent>(
    `SELECT id, from_status AS fromStatus, to_status AS toStatus, changed_at AS changedAt
     FROM shipment_status_history WHERE shipment_id = ? ORDER BY position`,
  );
  private readonly countShipments = this.database.prepare<ShipmentFilter, number>(
    `SELECT count(*) FROM shipments ${shipmentFilter}`,
  ).pluck();
  private readonly selectShipments = this.database.prepare<ShipmentPage, Shipment>(
    `SELECT ${shipmentColumns} FROM shipments ${shipmentFilter}
     ORDER BY position LIMIT @limit OFFSET @offset`,
  );
  private readonly setStatus = this.database.prepare<[ShipmentStatus, string]>(
    'UPDATE shipments SET status = ? WHERE id = ?',
  );
  private readonly saveDetails = this.database.prepare<CreateShipmentInput & { id: string }>(
    `UPDATE shipments
     SET origin_warehouse_id = @originWarehouseId, destination_city = @destinationCity,
       estimated_delivery_at = @estimatedDeliveryAt
     WHERE id = @id`,
  );
  private readonly appendEvent = this.database.prepare<ShipmentStatusEvent & { shipmentId: string }>(
    insertStatusEvent,
  );

  onModuleDestroy(): void {
    this.database.close();
  }

  readonly findById = this.database.transaction((id: string): ShipmentDetail | undefined => {
    const shipment = this.selectShipment.get(id);
    return shipment && { ...shipment, history: this.selectHistory.all(id) };
  });

  readonly create = this.database.transaction((input: CreateShipmentInput): ShipmentDetail => {
    const position = this.nextPosition.get() ?? 1;
    const shipment: Shipment = {
      ...input,
      id: `shipment-${randomUUID()}`,
      trackingNumber: `SHP-${20_000 + position}`,
      status: shipmentStatuses.PREPARING,
    };
    const event: ShipmentStatusEvent = {
      id: randomUUID(),
      fromStatus: null,
      toStatus: shipment.status,
      changedAt: new Date().toISOString(),
    };
    this.saveShipment.run(shipment);
    this.appendEvent.run({ ...event, shipmentId: shipment.id });
    return { ...shipment, history: [event] };
  }).immediate;

  readonly updateStatus = this.database.transaction(
    (id: string, status: ShipmentStatus): ShipmentDetail => {
      const current = this.selectShipment.get(id);
      if (!current) {
        throw new NotFoundException('Shipment not found.');
      }
      const fromStatus = current.status;
      if (!allowedNextStatuses[fromStatus].includes(status)) {
        throw new ConflictException(`Cannot change shipment status from ${fromStatus} to ${status}.`);
      }

      this.setStatus.run(status, id);
      this.appendEvent.run({
        id: randomUUID(),
        shipmentId: id,
        fromStatus,
        toStatus: status,
        changedAt: new Date().toISOString(),
      });
      return { ...current, status, history: this.selectHistory.all(id) };
    },
  ).immediate;

  readonly updateDetails = this.database.transaction(
    (id: string, changes: UpdateShipmentDetailsInput): ShipmentDetail => {
      const current = this.selectShipment.get(id);
      if (!current) {
        throw new NotFoundException('Shipment not found.');
      }

      const shipment = { ...current, ...changes };
      this.saveDetails.run(shipment);
      return { ...shipment, history: this.selectHistory.all(id) };
    },
  ).immediate;

  readonly list = this.database.transaction(
    ({ status, query, page, pageSize }: ShipmentsListQuery): ShipmentsListResponse => {
      const filter = { status: status ?? null, search: query?.trim().toLowerCase() ?? '' };
      const offset = BigInt(page - 1) * BigInt(pageSize);
      return {
        items: this.selectShipments.all({ ...filter, limit: pageSize, offset }),
        total: this.countShipments.get(filter) ?? 0,
        page,
        pageSize,
      };
    },
  );
}
