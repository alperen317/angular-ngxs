import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import Database from 'better-sqlite3';

import { shipmentStatuses, type ShipmentDetail } from './shipment.model';
import { generateMockShipments } from './mock-shipments.js';
import { sampleShipments } from './sample-shipments';

const statusValues = Object.values(shipmentStatuses).map((status) => `'${status}'`).join(', ');
const schema = `
  CREATE TABLE shipments (
    position INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    tracking_number TEXT NOT NULL UNIQUE,
    origin_warehouse_id TEXT NOT NULL,
    destination_city TEXT NOT NULL,
    estimated_delivery_at TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN (${statusValues})),
    archived_at TEXT,
    version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1)
  ) STRICT;

  CREATE TABLE shipment_status_history (
    position INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    shipment_id TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
    from_status TEXT CHECK (from_status IN (${statusValues})),
    to_status TEXT NOT NULL CHECK (to_status IN (${statusValues})),
    changed_at TEXT NOT NULL
  ) STRICT;

  CREATE INDEX shipment_history_order ON shipment_status_history(shipment_id, position);
`;

export const insertShipment = `
  INSERT INTO shipments (
    id, tracking_number, origin_warehouse_id, destination_city, estimated_delivery_at, status,
    archived_at, version
  ) VALUES (
    @id, @trackingNumber, @originWarehouseId, @destinationCity, @estimatedDeliveryAt, @status,
    @archivedAt, @version
  )
`;

export const insertStatusEvent = `
  INSERT INTO shipment_status_history (id, shipment_id, from_status, to_status, changed_at)
  VALUES (@id, @shipmentId, @fromStatus, @toStatus, @changedAt)
`;

export function openShipmentDatabase(
  loadSeed: () => readonly ShipmentDetail[] = () =>
    generateMockShipments(process.env.MOCK_SHIPMENT_COUNT, sampleShipments),
): Database.Database {
  const path = process.env.SHIPMENTS_DB_PATH ?? resolve(__dirname, '../../data/shipments.sqlite');
  if (path !== ':memory:') {
    mkdirSync(dirname(resolve(path)), { recursive: true });
  }
  const database = new Database(path);

  try {
    database.pragma('foreign_keys = ON');
    database.function('lower_city', { deterministic: true }, (city) => String(city).toLowerCase());
    database.transaction(() => {
      const version = database.pragma('user_version', { simple: true });
      if (version === 5) {
        return;
      }
      if (version === 1) {
        database.exec('ALTER TABLE shipments ADD COLUMN archived_at TEXT');
      }
      if (version === 1 || version === 2) {
        database.exec('ALTER TABLE shipments ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1)');
      }
      if (![0, 1, 2, 3, 4].includes(Number(version))) {
        throw new Error(`Unsupported shipment database schema version: ${version}.`);
      }

      if (version === 0) {
        database.exec(schema);
        const insertShipmentRow = database.prepare(insertShipment);
        const insertEvent = database.prepare(insertStatusEvent);
        for (const { history, archivedAt = null, version = 1, ...shipment } of loadSeed()) {
          insertShipmentRow.run({ ...shipment, archivedAt, version });
          for (const event of history) {
            insertEvent.run({ ...event, shipmentId: shipment.id });
          }
        }
      }
      database.exec(`
        CREATE TABLE IF NOT EXISTS warehouses (
          id TEXT PRIMARY KEY, label TEXT NOT NULL COLLATE NOCASE UNIQUE, location TEXT
        ) STRICT;
        INSERT OR IGNORE INTO warehouses VALUES
          ('warehouse-1', 'Warehouse 1', NULL), ('warehouse-2', 'Warehouse 2', NULL);
      `);
      database.exec(`
        ALTER TABLE warehouses ADD COLUMN latitude REAL;
        ALTER TABLE warehouses ADD COLUMN longitude REAL;
        ALTER TABLE shipments ADD COLUMN destination_address TEXT;
        ALTER TABLE shipments ADD COLUMN destination_latitude REAL;
        ALTER TABLE shipments ADD COLUMN destination_longitude REAL;
      `);
      database.pragma('user_version = 5');
    }).immediate();
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}
