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
  type Warehouse,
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
  destination_city AS destinationCity, estimated_delivery_at AS estimatedDeliveryAt, status,
  destination_address AS destinationAddress, destination_latitude AS destinationLatitude,
  destination_longitude AS destinationLongitude
`;

const overdueCondition = `status != @deliveredStatus
  AND julianday(estimated_delivery_at) < julianday(@now)`;

const dueTodayCondition = `status != @deliveredStatus
  AND julianday(estimated_delivery_at) >= julianday(@now)
  AND date(estimated_delivery_at, '+03:00') = date(@now, '+03:00')`;

const shipmentFilter = `
  WHERE (archived_at IS NOT NULL) = @archived
    AND (@status IS NULL OR status = @status)
    AND (@warehouseId IS NULL OR origin_warehouse_id = @warehouseId)
    AND (@deliveryFrom IS NULL OR date(estimated_delivery_at, '+03:00') >= @deliveryFrom)
    AND (@deliveryTo IS NULL OR date(estimated_delivery_at, '+03:00') <= @deliveryTo)
    AND (@overdueOnly = 0 OR (${overdueCondition}))
    AND (@dueTodayOnly = 0 OR (${dueTodayCondition}))
    AND (@search = '' OR instr(lower(tracking_number), @search) > 0
      OR instr(lower_city(destination_city), @search) > 0)
`;

interface ShipmentFilter {
  readonly archived: 0 | 1;
  readonly status: ShipmentStatus | null;
  readonly warehouseId: string | null;
  readonly deliveryFrom: string | null;
  readonly deliveryTo: string | null;
  readonly overdueOnly: 0 | 1;
  readonly dueTodayOnly: 0 | 1;
  readonly now: string;
  readonly deliveredStatus: ShipmentStatus;
  readonly search: string;
}

interface ShipmentPage extends ShipmentFilter {
  readonly limit: number;
  readonly offset: bigint;
}

type StoredShipment = Shipment & Pick<ShipmentDetail, 'archivedAt' | 'version'>;

@Injectable()
export class ShipmentsService implements OnModuleDestroy {
  private readonly database = openShipmentDatabase();
  private readonly selectWarehouses = this.database.prepare<[], Warehouse>(
    'SELECT id, label, location, latitude, longitude FROM warehouses ORDER BY label, id',
  );
  private readonly findWarehouse = this.database.prepare<[string], { id: string }>(
    'SELECT id FROM warehouses WHERE id = ?',
  );
  private readonly selectWarehouse = this.database.prepare<[string], Warehouse>(
    'SELECT id, label, location, latitude, longitude FROM warehouses WHERE id = ?',
  );
  private readonly insertWarehouse = this.database.prepare<Warehouse>(
    'INSERT INTO warehouses (id, label, location, latitude, longitude) VALUES (@id, @label, @location, @latitude, @longitude) ON CONFLICT(label) DO NOTHING',
  );
  private readonly saveWarehouseLocation = this.database.prepare<[string, number | null, number | null, string], Warehouse>(
    'UPDATE warehouses SET location = ?, latitude = ?, longitude = ? WHERE id = ? RETURNING id, label, location, latitude, longitude',
  );

  listWarehouses(): Warehouse[] {
    return this.selectWarehouses.all();
  }

  readonly warehouseExists = (id: string): boolean => !!this.findWarehouse.get(id);

  createWarehouse(label: string, location: string, latitude: number | null, longitude: number | null): Warehouse {
    const warehouse = { id: `warehouse-${randomUUID()}`, label, location, latitude, longitude };
    if (this.insertWarehouse.run(warehouse).changes === 0) {
      throw new ConflictException('A warehouse with this name already exists.');
    }
    return warehouse;
  }

  updateWarehouseLocation(id: string, location: string, latitude: number | null, longitude: number | null): Warehouse {
    const warehouse = this.saveWarehouseLocation.get(location, latitude, longitude, id);
    if (!warehouse) throw new NotFoundException('Warehouse not found.');
    return warehouse;
  }
  private readonly saveShipment = this.database.prepare<StoredShipment>(insertShipment);
  private readonly nextPosition = this.database.prepare<[], number>(
    'SELECT coalesce(max(position), 0) + 1 FROM shipments',
  ).pluck();
  private readonly selectShipment = this.database.prepare<[string], StoredShipment>(
    `SELECT ${shipmentColumns}, archived_at AS archivedAt, version FROM shipments WHERE id = ?`,
  );
  private readonly selectHistory = this.database.prepare<[string], ShipmentStatusEvent>(
    `SELECT id, from_status AS fromStatus, to_status AS toStatus, changed_at AS changedAt
     FROM shipment_status_history WHERE shipment_id = ? ORDER BY position`,
  );
  private readonly summarizeShipments = this.database.prepare<
    ShipmentFilter, { status: ShipmentStatus; count: number; overdue: number }
  >(`SELECT status, count(*) AS count, count(CASE WHEN ${overdueCondition} THEN 1 END) AS overdue
      FROM shipments ${shipmentFilter} GROUP BY status`);
  private readonly countOverdueByWarehouse = this.database.prepare<
    ShipmentFilter, { warehouseId: string; count: number }
  >(`SELECT origin_warehouse_id AS warehouseId, count(*) AS count
      FROM shipments ${shipmentFilter} GROUP BY origin_warehouse_id`);
  private readonly countPriorities = this.database.prepare<
    ShipmentFilter, { overdue: number; dueToday: number }
  >(`SELECT count(CASE WHEN ${overdueCondition} THEN 1 END) AS overdue,
      count(CASE WHEN ${dueTodayCondition} THEN 1 END) AS dueToday
      FROM shipments ${shipmentFilter}`);
  private readonly selectShipments = this.database.prepare<ShipmentPage, Shipment>(
    `SELECT ${shipmentColumns} FROM shipments ${shipmentFilter}
     ORDER BY position LIMIT @limit OFFSET @offset`,
  );
  private readonly setStatus = this.database.prepare<[ShipmentStatus, string]>(
    'UPDATE shipments SET status = ?, version = version + 1 WHERE id = ?',
  );
  private readonly saveArchiveDate = this.database.prepare<[string | null, string]>(
    'UPDATE shipments SET archived_at = ?, version = version + 1 WHERE id = ?',
  );
  private readonly saveDetails = this.database.prepare<CreateShipmentInput & { id: string }>(
    `UPDATE shipments
     SET origin_warehouse_id = @originWarehouseId, destination_city = @destinationCity,
       estimated_delivery_at = @estimatedDeliveryAt, version = version + 1
     WHERE id = @id`,
  );
  private readonly saveDestination = this.database.prepare<[string | null, number | null, number | null, string]>(
    'UPDATE shipments SET destination_address = ?, destination_latitude = ?, destination_longitude = ? WHERE id = ?',
  );

  private writeDestination(shipment: StoredShipment): void {
    this.saveDestination.run(shipment.destinationAddress ?? null, shipment.destinationLatitude ?? null,
      shipment.destinationLongitude ?? null, shipment.id);
  }
  private readonly appendEvent = this.database.prepare<ShipmentStatusEvent & { shipmentId: string }>(
    insertStatusEvent,
  );

  onModuleDestroy(): void {
    this.database.close();
  }

  readonly findById = this.database.transaction((id: string): ShipmentDetail | undefined => {
    const shipment = this.selectShipment.get(id);
    return shipment && this.shipmentDetails(shipment);
  });

  private shipmentDetails(shipment: StoredShipment): ShipmentDetail {
    return {
      ...shipment,
      originWarehouse: this.selectWarehouse.get(shipment.originWarehouseId) ?? null,
      history: this.selectHistory.all(shipment.id),
    };
  }

  readonly create = this.database.transaction((input: CreateShipmentInput): ShipmentDetail =>
    this.insertShipment(input),
  ).immediate;

  readonly createBatch = this.database.transaction((inputs: readonly CreateShipmentInput[]): ShipmentDetail[] =>
    inputs.map((input) => this.insertShipment(input)),
  ).immediate;

  private insertShipment(input: CreateShipmentInput): ShipmentDetail {
    const position = this.nextPosition.get() ?? 1;
    const shipment: StoredShipment = {
      ...input,
      destinationAddress: input.destinationAddress ?? null,
      destinationLatitude: input.destinationLatitude ?? null,
      destinationLongitude: input.destinationLongitude ?? null,
      id: `shipment-${randomUUID()}`,
      trackingNumber: `SHP-${20_000 + position}`,
      status: shipmentStatuses.PREPARING,
      archivedAt: null,
      version: 1,
    };
    const event: ShipmentStatusEvent = {
      id: randomUUID(),
      fromStatus: null,
      toStatus: shipment.status,
      changedAt: new Date().toISOString(),
    };
    this.saveShipment.run(shipment);
    if (shipment.destinationLatitude !== null) this.writeDestination(shipment);
    this.appendEvent.run({ ...event, shipmentId: shipment.id });
    return this.shipmentDetails(shipment);
  }

  readonly updateStatus = this.database.transaction(
    (id: string, status: ShipmentStatus, version: number): ShipmentDetail => {
      const current = this.requireActiveShipment(id, version);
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
      return this.shipmentDetails({ ...current, status, version: current.version + 1 });
    },
  ).immediate;

  readonly updateDetails = this.database.transaction(
    (id: string, changes: UpdateShipmentDetailsInput, version: number): ShipmentDetail => {
      const current = this.requireActiveShipment(id, version);

      const shipment = { ...current, ...changes };
      this.saveDetails.run(shipment);
      this.writeDestination(shipment);
      return this.shipmentDetails({ ...shipment, version: current.version + 1 });
    },
  ).immediate;

  readonly setArchived = this.database.transaction(
    (id: string, archived: boolean, version: number): ShipmentDetail => {
      const current = this.requireShipment(id, version);
      const archivedAt = archived ? (current.archivedAt ?? new Date().toISOString()) : null;
      const changed = archivedAt !== current.archivedAt;
      if (changed) {
        this.saveArchiveDate.run(archivedAt, id);
      }
      return this.shipmentDetails({
        ...current, archivedAt, version: current.version + Number(changed),
      });
    },
  ).immediate;

  readonly list = this.database.transaction(
    (query: ShipmentsListQuery): ShipmentsListResponse => {
      const { archived, status, warehouseId, deliveryFrom, deliveryTo, overdue, dueToday, page, pageSize } =
        query;
      const filter: ShipmentFilter = {
        archived: archived ? 1 : 0,
        status: status ?? null,
        warehouseId: warehouseId ?? null,
        deliveryFrom: deliveryFrom ?? null,
        deliveryTo: deliveryTo ?? null,
        overdueOnly: overdue ? 1 : 0,
        dueTodayOnly: dueToday && !overdue ? 1 : 0,
        now: new Date().toISOString(),
        deliveredStatus: shipmentStatuses.DELIVERED,
        search: query.query?.trim().toLowerCase() ?? '',
      };
      const offset = BigInt(page - 1) * BigInt(pageSize);
      // Keep the status distribution available when a status drill-down is selected.
      const groups = this.summarizeShipments.all({ ...filter, status: null });
      const counts: Record<ShipmentStatus, number> = {
        PREPARING: 0, IN_TRANSIT: 0, DELAYED: 0, DELIVERED: 0,
      };
      let scopeTotal = 0;
      let overdueCount = 0;
      for (const group of groups) {
        counts[group.status] = group.count;
        scopeTotal += group.count;
        overdueCount += group.overdue;
      }
      // Keep both warehouses comparable when one is selected in the list.
      const overdueByWarehouse = Object.fromEntries(
        this.countOverdueByWarehouse.all({ ...filter, overdueOnly: 1, dueTodayOnly: 0, warehouseId: null })
          .map(({ warehouseId, count }) => [warehouseId, count]),
      );
      const warehouses = this.listWarehouses();
      const warehouseById = new Map(warehouses.map((warehouse) => [warehouse.id, warehouse]));
      const priority = this.countPriorities.get({ ...filter, overdueOnly: 0, dueTodayOnly: 0 })!;
      return {
        items: this.selectShipments.all({ ...filter, limit: pageSize, offset }).map((shipment) => ({
          ...shipment, originWarehouse: warehouseById.get(shipment.originWarehouseId) ?? null,
        })),
        total: status ? counts[status] : scopeTotal,
        page,
        pageSize,
        summary: { counts, overdue: overdueCount, overdueByWarehouse, priority },
        warehouses,
      };
    },
  );

  private requireShipment(id: string, version: number): StoredShipment {
    const shipment = this.selectShipment.get(id);
    if (!shipment) {
      throw new NotFoundException('Shipment not found.');
    }
    if (shipment.version !== version) {
      throw new ConflictException('The shipment has changed. Reload it before saving.');
    }
    return shipment;
  }

  private requireActiveShipment(id: string, version: number): StoredShipment {
    const shipment = this.requireShipment(id, version);
    if (shipment.archivedAt !== null) {
      throw new ConflictException('Restore the shipment before making changes.');
    }
    return shipment;
  }
}
