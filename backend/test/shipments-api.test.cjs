const assert = require('node:assert/strict');
const { test } = require('node:test');
const Database = require('better-sqlite3');
const { createShipmentTestServer } = require('./support/shipment-test-server.cjs');

async function start(t) {
  const server = await createShipmentTestServer();
  t.after(() => server.close());

  async function get(path = '') {
    const response = await fetch(`${server.url}/api/shipments${path}`);
    assert.equal(response.status, 200);
    return response.json();
  }

  function write(method, path, body) {
    return fetch(`${server.url}/api/shipments${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  return { server, get, write };
}

test('creates all batch rows with history or rolls back the whole batch', async (t) => {
  const { server, get, write } = await start(t);
  const first = {
    originWarehouseId: 'warehouse-1',
    destinationCity: 'Ankara',
    estimatedDeliveryAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
  const second = { ...first, destinationCity: 'Bursa' };
  assert.equal((await write('POST', '/batch', [first, { ...second, originWarehouseId: 'bad' }])).status, 400);
  assert.equal((await get()).total, 4);

  const database = new Database(server.databasePath);
  try {
    database.exec(`CREATE TRIGGER reject_batch_row BEFORE INSERT ON shipments
      WHEN NEW.destination_city = 'Bursa' BEGIN SELECT RAISE(ABORT, 'batch test'); END`);
    assert.equal((await write('POST', '/batch', [first, second])).status, 500);
    assert.equal((await get()).total, 4);
    database.exec('DROP TRIGGER reject_batch_row');
  } finally {
    database.close();
  }

  const response = await write('POST', '/batch', [first, second]);
  assert.equal(response.status, 201);
  const saved = await response.json();
  assert.deepEqual(saved.map((row) => row.destinationCity), ['Ankara', 'Bursa']);
  assert.deepEqual(saved.map((row) => row.history[0].toStatus), ['PREPARING', 'PREPARING']);
  assert.equal((await get()).total, 6);
});

test('applies delivery and warehouse filters before counting and paging', async (t) => {
  const { server, get } = await start(t);
  const database = new Database(server.databasePath);
  try {
    const estimate = database.prepare('UPDATE shipments SET estimated_delivery_at = ? WHERE id = ?');
    estimate.run('2000-01-01T20:59:59.999Z', 'shipment-101');
    estimate.run('2000-01-01T21:00:00.000Z', 'shipment-102');
    estimate.run('2100-01-01T00:00:00.000Z', 'shipment-103');
    estimate.run('2000-01-01T21:00:00Z', 'shipment-104');
  } finally {
    database.close();
  }

  const bounds = '?deliveryFrom=2000-01-02&deliveryTo=2000-01-02';
  const first = await get(`${bounds}&pageSize=1`);
  const second = await get(`${bounds}&pageSize=1&page=2`);
  assert.equal(first.total, 2);
  assert.equal(second.total, 2);
  assert.deepEqual(first.summary, {
    counts: { PREPARING: 0, IN_TRANSIT: 0, DELAYED: 1, DELIVERED: 1 },
    overdue: 1,
    overdueByWarehouse: { 'warehouse-2': 1 },
    priority: { overdue: 1, dueToday: 0 },
  });
  assert.deepEqual(second.summary, first.summary);
  const delivered = await get(`${bounds}&status=DELIVERED`);
  assert.equal(delivered.total, 1);
  assert.deepEqual(delivered.summary, {
    ...first.summary, overdueByWarehouse: {}, priority: { overdue: 0, dueToday: 0 },
  });
  assert.deepEqual(first.items.map(({ id }) => id), ['shipment-102']);
  assert.deepEqual(second.items.map(({ id }) => id), ['shipment-104']);

  const overdue = await get('?overdue=true&warehouseId=warehouse-1&status=IN_TRANSIT&q=ankara');
  assert.equal(overdue.total, 1);
  assert.deepEqual(overdue.summary, {
    counts: { PREPARING: 0, IN_TRANSIT: 1, DELAYED: 0, DELIVERED: 0 },
    overdue: 1,
    overdueByWarehouse: { 'warehouse-1': 1 },
    priority: { overdue: 1, dueToday: 0 },
  });
  const warehouseScope = await get('?overdue=true&warehouseId=warehouse-2&pageSize=1');
  assert.equal(warehouseScope.total, 1);
  assert.deepEqual(warehouseScope.summary.overdueByWarehouse, { 'warehouse-1': 1, 'warehouse-2': 1 });
  assert.deepEqual(overdue.items.map(({ id }) => id), ['shipment-101']);
  assert.equal((await get('?overdue=true&status=DELIVERED')).total, 0);
  assert.equal((await get('?overdue=true&status=PREPARING')).total, 0);
  const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  const endOfDay = new Date(`${today}T23:59:59.999+03:00`).toISOString();
  const priorityDb = new Database(server.databasePath);
  try {
    const estimate = priorityDb.prepare('UPDATE shipments SET estimated_delivery_at = ? WHERE id = ?');
    estimate.run(endOfDay, 'shipment-101');
    estimate.run(endOfDay, 'shipment-102');
    estimate.run(endOfDay, 'shipment-103');
  } finally {
    priorityDb.close();
  }
  const dueToday = await get('?dueToday=true&pageSize=1');
  assert.equal(dueToday.total, 2);
  assert.deepEqual(dueToday.items.map(({ id }) => id), ['shipment-101']);
  assert.deepEqual(dueToday.summary.priority, { overdue: 1, dueToday: 2 });
  assert.deepEqual((await get('?dueToday=true&page=2&pageSize=1')).items.map(({ id }) => id), ['shipment-103']);
  const otherPriority = await get('?overdue=true&pageSize=1');
  assert.deepEqual(otherPriority.items.map(({ id }) => id), ['shipment-104']);
  assert.deepEqual(otherPriority.summary.priority, dueToday.summary.priority);
  assert.deepEqual((await get('?dueToday=true&warehouseId=warehouse-1')).summary.priority, {
    overdue: 0, dueToday: 1,
  });
  assert.equal((await fetch(`${server.url}/api/shipments?deliveryFrom=2026-02-30`)).status, 400);
  assert.equal((await fetch(`${server.url}/api/shipments?deliveryFrom=2000-01-02&deliveryTo=2000-01-01`)).status, 400);
});

test('persists a created shipment, edits, and status history across a server restart', async (t) => {
  const { server, get, write } = await start(t);
  const input = {
    originWarehouseId: 'warehouse-1',
    destinationCity: '  Edirne  ',
    estimatedDeliveryAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
  const rejected = await write('POST', '', { ...input, destinationCity: ' ' });
  assert.equal(rejected.status, 400);
  const creation = await write('POST', '', input);
  assert.equal(creation.status, 201);
  const created = await creation.json();
  assert.equal(created.version, 1);
  assert.equal(created.destinationCity, 'Edirne');
  assert.equal(created.status, 'PREPARING');
  assert.deepEqual(created.history.map(({ fromStatus, toStatus }) => [fromStatus, toStatus]), [
    [null, 'PREPARING'],
  ]);

  const path = `/${created.id}`;
  const edit = await write('PATCH', path, { destinationCity: 'Bursa', version: 1 });
  assert.equal(edit.status, 200);
  const edited = await edit.json();
  assert.deepEqual(edited, { ...created, destinationCity: 'Bursa', version: 2 });

  const status = await write('PATCH', `${path}/status`, { status: 'IN_TRANSIT', version: 2 });
  assert.equal(status.status, 200);
  const updated = await status.json();
  assert.equal(updated.version, 3);
  assert.deepEqual(updated.history.slice(0, -1), created.history);
  assert.equal(updated.history.at(-1).fromStatus, 'PREPARING');
  assert.equal(updated.history.at(-1).toStatus, 'IN_TRANSIT');

  await server.restart();
  assert.deepEqual(await get(path), updated);
  const list = await get('?q=bursa&status=IN_TRANSIT');
  assert.deepEqual(list.items.map(({ id }) => id), [created.id]);
});

test('moves archived shipments between scopes and restores their existing history', async (t) => {
  const { server, get, write } = await start(t);
  const path = '/shipment-104';
  const before = await get(path);
  const archivedResult = await write('PATCH', `${path}/archive`, { archived: true, version: before.version });
  assert.equal(archivedResult.status, 200);
  const archived = await archivedResult.json();
  assert.equal(archived.version, before.version + 1);
  assert.ok(Date.parse(archived.archivedAt));
  assert.deepEqual(archived.history, before.history);

  const scope = `q=${before.trackingNumber}&status=DELAYED&warehouseId=warehouse-2`;
  assert.equal((await get(`?${scope}`)).total, 0);
  assert.equal((await get(`?archived=true&${scope}`)).total, 1);
  assert.equal((await write('PATCH', path, { destinationCity: 'Bursa', version: archived.version })).status, 409);

  await server.restart();
  assert.deepEqual(await get(path), archived);
  const restore = await write('PATCH', `${path}/archive`, { archived: false, version: archived.version });
  assert.equal(restore.status, 200);
  assert.deepEqual(await restore.json(), { ...before, version: archived.version + 1 });
  assert.equal((await get(`?${scope}`)).total, 1);
  assert.equal((await get(`?archived=true&${scope}`)).total, 0);
});

test('rejects stale writes and rolls back a status when history insertion fails', async (t) => {
  const { server, get, write } = await start(t);
  const path = '/shipment-104';
  const original = await get(path);
  const responses = await Promise.all([
    write('PATCH', path, { destinationCity: 'Ankara', version: original.version }),
    write('PATCH', path, { destinationCity: 'Bursa', version: original.version }),
  ]);
  assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 409]);
  const winner = await responses.find(({ status }) => status === 200).json();
  assert.equal(winner.version, original.version + 1);
  assert.deepEqual(await get(path), winner);
  assert.equal((await write('PATCH', `${path}/status`, {
    status: 'IN_TRANSIT', version: original.version,
  })).status, 409);

  const database = new Database(server.databasePath);
  try {
    database.exec(`
      CREATE TRIGGER fail_test_history_insert BEFORE INSERT ON shipment_status_history
      BEGIN SELECT RAISE(ABORT, 'Test history insertion failure'); END;
    `);
    const failed = await write('PATCH', `${path}/status`, { status: 'IN_TRANSIT', version: winner.version });
    assert.equal(failed.status, 500);
    assert.deepEqual(await get(path), winner);
  } finally {
    database.close();
  }
});

test('upgrades a version 2 database without losing archived records or history', async (t) => {
  const { server, get, write } = await start(t);
  const path = '/shipment-104';
  const archivedResult = await write('PATCH', `${path}/archive`, { archived: true, version: 1 });
  assert.equal(archivedResult.status, 200);
  const archived = await archivedResult.json();

  const database = new Database(server.databasePath);
  try {
    database.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE shipments DROP COLUMN version;
      ALTER TABLE shipments DROP COLUMN destination_address;
      ALTER TABLE shipments DROP COLUMN destination_latitude;
      ALTER TABLE shipments DROP COLUMN destination_longitude;
      DROP TABLE warehouses;
      PRAGMA user_version = 2;
      COMMIT;
    `);
  } finally {
    database.close();
  }

  await server.restart();
  assert.deepEqual(await get(path), { ...archived, version: 1 });
  assert.equal((await get('?archived=true')).total, 1);
  assert.equal((await get()).total, 3);
});
