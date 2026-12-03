const { test, expect } = require('./shipment-fixture.cjs');

async function chooseOption(page, select, option) {
  await select.press('Enter');
  await page.getByRole('option', { name: option, exact: true }).click();
}

test('creates and edits a shipment through the Angular forms', async ({ page }) => {
  await page.goto('/');
  const pagination = page.getByLabel('Shipments pagination');
  await expect(pagination).toContainText('1 – 4 of 4');
  await expect(page.getByRole('button', { name: 'NGXS Activity' })).toHaveCount(0);
  await page.getByRole('button', { name: 'New shipment' }).click();
  const create = page.getByRole('region', { name: 'Create shipment' });
  await create.getByRole('button', { name: 'Create shipment' }).click();
  await expect(create.getByText('Select a warehouse.')).toBeVisible();

  await chooseOption(page, create.getByRole('combobox', { name: 'Origin warehouse' }), 'Warehouse 1');
  await create.getByRole('textbox', { name: 'Destination city' }).fill('Edirne');
  const [day, time] = new Date(Date.now() + 86_400_000).toISOString().slice(0, 16).split('T');
  const date = day.split('-').reverse().join('.');
  await create.getByLabel('Delivery date (UTC+3)').fill(date);
  await create.getByLabel('Delivery time (UTC+3)').fill(time);
  const response = page.waitForResponse((result) =>
    result.url().endsWith('/api/shipments') && result.request().method() === 'POST');
  await create.getByRole('button', { name: 'Create shipment' }).click();
  const saved = await response;
  expect(saved.status()).toBe(201);
  const shipment = await saved.json();
  expect(shipment.estimatedDeliveryAt).toBe(new Date(`${day}T${time}+03:00`).toISOString());
  await expect(pagination).toContainText('1 – 5 of 5');
  await page.getByRole('status').getByRole('link', { name: shipment.trackingNumber }).click();
  await expect(page.getByRole('heading', { name: shipment.trackingNumber })).toBeVisible();
  await expect(page.getByText('Created as Preparing', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Edit details' }).click();
  const city = page.getByRole('textbox', { name: 'Destination city' });
  await expect(city).toHaveValue('Edirne');
  await city.fill('Ankara');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByRole('status').getByText('Shipment details updated.')).toBeVisible();
  await page.reload();
  await expect(page.locator('.shipment-facts')).toContainText('Ankara');
  await expect(page.locator('.shipment-facts time')).toHaveText(`${date}, ${time}`);
  await expect(page.locator('.shipment-facts time')).toHaveAttribute('datetime', shipment.estimatedDeliveryAt);
  await expect(page.getByRole('region', { name: 'Status history' }).getByRole('listitem'))
    .toHaveCount(1);
});

test('adds a warehouse with a location and uses it after reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add warehouse' }).click();
  const warehouseForm = page.getByRole('region', { name: 'Add warehouse' });
  await warehouseForm.getByRole('button', { name: 'Save warehouse' }).click();
  await expect(warehouseForm.getByText('Enter a warehouse location.')).toBeVisible();
  await warehouseForm.getByLabel('Warehouse name').fill('Anatolia Hub');
  await warehouseForm.getByLabel('Location', { exact: true }).fill('Kadıköy, İstanbul');
  await warehouseForm.getByRole('button', { name: 'Save warehouse' }).click();
  await expect(page.getByText('Warehouse Anatolia Hub added', { exact: false })).toBeVisible();
  const chart = page.getByRole('region', { name: 'Overdue by warehouse' });
  await expect(chart.getByRole('button', { name: 'Anatolia Hub 0' })).toBeVisible();
  await page.reload();
  await expect(chart.getByRole('button', { name: 'Anatolia Hub 0' })).toBeVisible();
  await page.getByRole('button', { name: 'Add warehouse' }).click();
  await page.getByText('Existing warehouses', { exact: true }).click();
  await page.getByRole('button', { name: 'Edit location for Anatolia Hub' }).click();
  const edit = page.getByRole('region', { name: 'Edit warehouse location' });
  await expect(edit.getByLabel('Location', { exact: true })).toHaveValue('Kadıköy, İstanbul');
  await edit.getByLabel('Location', { exact: true }).fill('Üsküdar, İstanbul');
  await edit.getByRole('button', { name: 'Save warehouse' }).click();
  await expect(page.getByText('Warehouse Anatolia Hub updated', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'New shipment' }).click();
  const creation = page.getByRole('region', { name: 'Create shipment' });
  await chooseOption(page, creation.getByRole('combobox', { name: 'Origin warehouse' }), 'Anatolia Hub');
  await creation.getByRole('textbox', { name: 'Destination city' }).fill('Ankara');
  await creation.getByLabel('Delivery date (UTC+3)').fill('15.01.2099');
  await creation.getByLabel('Delivery time (UTC+3)').fill('14:30');
  await creation.getByRole('button', { name: 'Create shipment' }).click();
  const link = page.getByRole('status').filter({ hasText: 'was created' }).getByRole('link');
  await link.click();
  await expect(page).toHaveURL(/\/shipments\/shipment-/);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Overview', exact: true })).toContainText('Üsküdar, İstanbul');
});

test('chooses warehouse and destination locations on the map and persists both pins', async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ status: 204 }));
  let routeAvailable = true;
  await page.route('https://routing.openstreetmap.de/routed-car/route/v1/driving/**', (route) => {
    const coordinates = new URL(route.request().url()).pathname.split('/').pop()
      .split(';').map((point) => point.split(',').map(Number));
    return route.fulfill({ json: routeAvailable
      ? { code: 'Ok', routes: [{ geometry: { coordinates } }] }
      : { code: 'NoRoute' },
    });
  });
  await page.route('**/api/shipments/places/reverse?**', (route) => route.fulfill({
    json: { address: 'Map pin test address', latitude: 0, longitude: 0 },
  }));
  await page.route('**/api/shipments/places?q=Ankara', (route) => route.fulfill({
    json: [{ address: 'Ankara public square', city: 'Ankara', latitude: 39.92, longitude: 32.85 }],
  }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Add warehouse' }).click();
  const warehouseForm = page.getByRole('region', { name: 'Add warehouse' });
  await warehouseForm.getByLabel('Warehouse name').fill('Map Hub');
  await warehouseForm.getByRole('button', { name: 'Choose warehouse on map' }).click();
  const picker = page.getByRole('dialog');
  await expect(picker.getByRole('button', { name: 'Use map center' })).toBeEnabled();
  await picker.getByRole('region', { name: 'Location map' }).click({ position: { x: 110, y: 100 } });
  await expect(picker.getByText('Map pin test address', { exact: true })).toBeVisible();
  await picker.getByRole('button', { name: 'Use location' }).click();
  await expect(warehouseForm.getByLabel('Location', { exact: true })).toHaveValue('Map pin test address');
  await warehouseForm.getByRole('button', { name: 'Save warehouse' }).click();
  await expect(page.getByText(/Warehouse Map Hub added/)).toBeVisible();
  const warehouses = await (await page.request.get('/api/shipments/warehouses')).json();
  const warehouse = warehouses.find((row) => row.label === 'Map Hub');
  expect(warehouse.latitude).toEqual(expect.any(Number));
  expect(warehouse.longitude).not.toBe(0);
  expect(warehouse.location).toBe('Map pin test address');

  await page.getByRole('button', { name: 'New shipment' }).click();
  const form = page.getByRole('region', { name: 'Create shipment' });
  await chooseOption(page, form.getByRole('combobox', { name: 'Origin warehouse' }), 'Map Hub');
  await form.getByRole('button', { name: 'Choose destination on map' }).click();
  await picker.getByRole('textbox', { name: 'Search public places' }).fill('Ankara');
  await picker.getByRole('button', { name: 'Search', exact: true }).click();
  await picker.getByRole('button', { name: 'Ankara public square' }).click();
  await picker.getByRole('button', { name: 'Use location' }).click();
  await expect(form.getByRole('textbox', { name: 'Destination city' })).toHaveValue('Ankara');
  await form.getByLabel('Delivery date (UTC+3)').fill('15.01.2099');
  await form.getByLabel('Delivery time (UTC+3)').fill('14:30');
  await form.getByRole('button', { name: 'Create shipment' }).click();
  await page.getByRole('status').filter({ hasText: 'was created' }).getByRole('link').click();
  await expect(page).toHaveURL(/\/shipments\/shipment-/);
  await page.reload();
  const overview = page.getByRole('region', { name: 'Overview', exact: true });
  await expect(overview).toContainText('Ankara public square');
  const locations = page.getByRole('region', { name: 'Shipment locations' });
  const map = locations.getByRole('region', { name: 'Shipment map' });
  await map.scrollIntoViewIfNeeded();
  await expect(map.locator('.shipment-pin-warehouse')).toBeInViewport();
  await expect(map.locator('.shipment-pin-destination')).toBeInViewport();
  await expect(locations).toContainText('Map Hub · Map pin test address');
  await expect(locations).toContainText('Ankara public square');
  await expect(map.locator('.shipment-driving-route')).toBeVisible();
  await expect(locations).toContainText('Estimated driving route');
  routeAvailable = false;
  await page.reload();
  await expect(locations).toContainText('Driving route is unavailable.');
  await expect(map.locator('.shipment-pin-warehouse')).toBeVisible();
  await expect(map.locator('.shipment-pin-destination')).toBeVisible();
  const shipment = await (await page.request.get('/api' + new URL(page.url()).pathname)).json();
  expect(shipment.destinationLatitude).toBe(39.92);
  expect(shipment.destinationLongitude).toBe(32.85);
  expect(shipment.originWarehouse).toMatchObject({
    id: warehouse.id, location: 'Map pin test address',
    latitude: warehouse.latitude, longitude: warehouse.longitude,
  });
  const list = await (await page.request.get('/api/shipments?warehouseId=' + warehouse.id)).json();
  expect(list.items).toHaveLength(1);
  expect(list.items[0]).toMatchObject({
    originWarehouse: shipment.originWarehouse,
    destinationAddress: 'Ankara public square', destinationLatitude: 39.92, destinationLongitude: 32.85,
  });
  await page.getByRole('link', { name: 'Back to shipments' }).click();
  const row = page.getByRole('row').filter({ hasText: shipment.trackingNumber });
  await expect(row).toContainText('Map pin test address');
  await expect(row).toContainText('Ankara public square');
});

test('validates bulk rows, preserves them on failure, and saves them after retry', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Bulk draft' }).click();
  const draft = page.getByRole('region', { name: 'Bulk shipment draft' });
  const preview = draft.getByRole('region', { name: 'Draft preview' });
  const previewButton = draft.getByRole('button', { name: 'Preview draft' });
  await draft.getByRole('button', { name: 'Add row' }).click();
  await draft.getByRole('button', { name: 'Remove shipment 1' }).click();
  await draft.getByRole('button', { name: 'Add row' }).click();
  await previewButton.click();
  await expect(draft.getByText('Select a warehouse.')).toHaveCount(2);

  for (const [i, city] of ['Ankara', 'Bursa'].entries()) {
    const row = draft.getByRole('group', { name: `Shipment ${i + 1}` });
    const select = row.getByRole('combobox', { name: 'Origin warehouse' });
    await chooseOption(page, select, `Warehouse ${i + 1}`);
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await row.getByRole('textbox', { name: 'Destination city' }).fill(city);
    await row.getByLabel('Delivery date (UTC+3)').fill('15.01.2099');
    await row.getByLabel('Delivery time (UTC+3)').fill('14:30');
  }
  let writes = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST') writes++;
  });
  await previewButton.click();
  await expect(preview.getByRole('listitem')).toHaveCount(2);
  await expect(preview).toContainText('Warehouse 2 · Bursa');
  await draft.getByRole('textbox', { name: 'Destination city' }).first().fill('Izmir');
  await expect(preview).toHaveCount(0);
  expect(writes).toBe(0);

  await page.route('**/api/shipments/batch', (route) => route.fulfill({ status: 503 }), { times: 1 });
  await previewButton.click();
  const save = preview.getByRole('button', { name: 'Save shipments' });
  await save.click();
  await expect(preview.getByRole('alert')).toContainText('The shipments could not be saved');
  await expect(draft.getByRole('textbox', { name: 'Destination city' }).first()).toHaveValue('Izmir');
  await save.click();
  await expect(draft).toHaveCount(0);
  await expect(page.getByText('2 shipments saved.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Shipments pagination')).toContainText('1 – 6 of 6');
});

test('shows an optimistic status and rolls it back after a network error', async ({ page }) => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/shipments/shipment-101/status', async (route) => {
    await gate;
    await route.abort('failed');
  }, { times: 1 });

  const badge = page.locator('.shipment-status');
  const history = page.getByRole('region', { name: 'Status history' });
  const save = page.getByRole('button', { name: 'Save status' });
  try {
    await page.goto('/shipments/shipment-101');
    await expect(badge).toHaveText('In transit');
    await expect(history.getByRole('listitem')).toHaveCount(2);
    await chooseOption(page, page.getByRole('combobox', { name: 'Next status' }), 'Delivered');
    await save.click();
    await expect(badge).toHaveText('Delivered');
    await expect(save).toBeDisabled();
    await expect(history.getByRole('listitem')).toHaveCount(2);
  } finally {
    release();
  }

  await expect(page.getByRole('alert')).toContainText('The status could not be saved.');
  await expect(badge).toHaveText('In transit');
  await expect(save).toBeEnabled();
  await save.click();
  await expect(history.getByText('From In transit to Delivered', { exact: true })).toBeVisible();
  await expect(history.getByRole('listitem')).toHaveCount(3);
  await expect(badge).toHaveText('Delivered');
});

test('refreshes a stale tab and preserves its draft after a real conflict', async ({ page, context }) => {
  const other = await context.newPage();
  const detail = '/shipments/shipment-104';
  await Promise.all([page.goto(detail), other.goto(detail)]);
  await Promise.all([page, other].map((tab) => tab.getByRole('button', { name: 'Edit details' }).click()));
  await page.getByRole('textbox', { name: 'Destination city' }).fill('Adana');
  await chooseOption(other, other.getByRole('combobox', { name: 'Origin warehouse' }), 'Warehouse 1');

  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Shipment details updated.')).toBeVisible();
  const rejected = other.waitForResponse((response) =>
    response.url().endsWith(`/api${detail}`) && response.request().method() === 'PATCH');
  await other.getByRole('button', { name: 'Save details' }).click();
  expect((await rejected).status()).toBe(409);
  await expect(other.getByRole('alert')).toContainText('Review them before saving your draft again.');
  const facts = other.locator('.shipment-facts');
  await expect(facts).toContainText('Adana');
  await expect(other.getByRole('combobox', { name: 'Origin warehouse' })).toContainText('Warehouse 1');
  const fresh = await other.request.get(`/api${detail}`);
  expect(await fresh.json()).toMatchObject({ destinationCity: 'Adana', originWarehouseId: 'warehouse-2', version: 2 });

  await other.getByRole('button', { name: 'Save details' }).click();
  await expect(other.getByText('Shipment details updated.')).toBeVisible();
  await expect(facts).toContainText('Adana');
  await expect(facts).toContainText('Warehouse 1');
});

test('keeps a valid status draft after a second tab changes the shipment', async ({ page, context }) => {
  const stale = await context.newPage();
  const detail = '/shipments/shipment-101';
  await Promise.all([page.goto(detail), stale.goto(detail)]);
  await expect(stale.getByRole('button', { name: 'NGXS Activity' })).toHaveCount(0);
  const draft = stale.getByRole('combobox', { name: 'Next status' });
  await chooseOption(stale, draft, 'Delivered');
  await chooseOption(page, page.getByRole('combobox', { name: 'Next status' }), 'Delayed');
  await page.getByRole('button', { name: 'Save status' }).click();
  await expect(page.locator('.shipment-status')).toHaveText('Delayed');
  await expect(page.getByText('Status updated.', { exact: true })).toBeVisible();

  const rejected = stale.waitForResponse((response) =>
    response.url().endsWith(`/api${detail}/status`) && response.request().method() === 'PATCH');
  const save = stale.getByRole('button', { name: 'Save status' });
  await save.click();
  expect((await rejected).status()).toBe(409);
  const warning = stale.getByRole('alert').filter({ hasText: 'Status update rejected (HTTP 409)' });
  await expect(warning).toContainText('The latest status is shown.');
  await expect(stale.locator('.shipment-status')).toHaveText('Delayed');
  await expect(draft).toContainText('Delivered');
  await save.click();
  await expect(stale.getByText('From Delayed to Delivered', { exact: true })).toBeVisible();
});

test('keeps the status conflict visible after another tab archives the shipment', async ({ page, context }) => {
  const stale = await context.newPage();
  await stale.setViewportSize({ width: 390, height: 760 });
  const detail = '/shipments/shipment-101';
  await Promise.all([page.goto(detail), stale.goto(detail)]);
  await chooseOption(stale, stale.getByRole('combobox', { name: 'Next status' }), 'Delivered');
  await page.getByRole('button', { name: 'Archive shipment' }).click();
  await expect(page.getByRole('button', { name: 'Restore shipment' })).toBeVisible();

  await stale.getByRole('button', { name: 'Save status' }).click();
  const warning = stale.getByRole('alert').filter({ hasText: 'Status update rejected (HTTP 409)' });
  await expect(warning).toContainText('This shipment was archived.');
  await expect(warning).toBeFocused();
  await expect(warning).toBeInViewport();
  await expect(stale.getByRole('button', { name: 'Save status' })).toHaveCount(0);
});

test('keeps mobile results visible and lets users remove an applied filter', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?status=DELAYED&warehouseId=warehouse-2&overdue=true');
  const filters = page.getByRole('button', { name: 'Filters', exact: true });
  const result = page.getByRole('link', { name: 'SHP-2104' });
  const charts = page.getByRole('region', { name: 'Operations overview' });
  await expect(charts).not.toBeVisible();
  await page.getByRole('button', { name: 'Show charts' }).click();
  await expect(charts).toBeVisible();
  await page.getByRole('button', { name: 'Hide charts' }).click();
  await expect(filters).toHaveAttribute('aria-expanded', 'false');
  await expect(result).toBeInViewport();
  await expect(page.getByRole('columnheader', { name: 'Warehouse' })).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: 'Status' })).toBeVisible();

  const applied = page.getByRole('group', { name: 'Applied filters' });
  await applied.getByRole('button', { name: 'Remove Warehouse 2' }).click();
  await expect(applied.getByRole('button', { name: 'Remove Warehouse 2' })).toHaveCount(0);
  await expect(applied.getByRole('button', { name: 'Remove Delayed' })).toBeVisible();
  await expect(page).toHaveURL(/status=DELAYED&overdue=true$/);
  await expect(result).toBeVisible();

  await filters.click();
  await expect(page.getByRole('form', { name: 'Delivery filters' })).toBeVisible();
  await expect(filters).toHaveAttribute('aria-expanded', 'true');
  await filters.click();
  await expect(result).toBeInViewport();

  await page.setViewportSize({ width: 320, height: 760 });
  await expect(result).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(result.locator('xpath=ancestor::tr').locator('.compact-delivery')).toBeVisible();
  await applied.getByRole('button', { name: 'Clear all' }).click();
  await expect(applied).toHaveCount(0);
  await expect(page.getByRole('searchbox', { name: 'Search shipments' })).toBeFocused();
});

test('drills down from the operations chart without changing its scope totals', async ({ page }) => {
  await page.goto('/?pageSize=2');
  const overview = page.getByRole('region', { name: 'Operations overview' });
  const group = overview.getByRole('group', { name: 'Filter by shipment status' });
  const delayed = group.getByRole('button', { name: 'Delayed 1' });
  const pagination = page.getByLabel('Shipments pagination');
  await expect(overview.locator('.overview-totals')).toContainText('In scope4');
  await expect(pagination).toContainText('1 – 2 of 4');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(pagination).toContainText('3 – 4 of 4');
  await expect(delayed).toBeVisible();
  await delayed.focus();
  await delayed.press('Enter');
  await expect(page).toHaveURL(/status=DELAYED/);
  await expect(pagination).toContainText('1 – 1 of 1');
  await expect(delayed).toHaveAttribute('aria-pressed', 'true');
  await expect(delayed).toBeFocused();
  await expect(overview.locator('.overview-totals')).toContainText('In scope4');
  await delayed.click();
  await expect(pagination).toContainText('1 – 2 of 4');
  await expect(delayed).toHaveAttribute('aria-pressed', 'false');
});

test('filters overdue shipments from the warehouse chart and keeps both warehouse counts', async ({ page }) => {
  await page.goto('/?q=SHP-21&pageSize=2&page=2');
  const chart = page.getByRole('region', { name: 'Overdue by warehouse' });
  const warehouse1 = chart.getByRole('button', { name: 'Warehouse 1 0' });
  const warehouse2 = chart.getByRole('button', { name: 'Warehouse 2 1' });
  const table = page.getByRole('table', { name: 'Shipments' });
  const warehouseChip = page.getByRole('button', { name: 'Remove Warehouse 2' });
  await expect(warehouse1).toBeVisible();
  await warehouse2.press('Enter');
  await expect(page).toHaveURL(/q=SHP-21&pageSize=2&warehouseId=warehouse-2&overdue=true$/);
  await expect(warehouse2).toHaveAttribute('aria-pressed', 'true');
  await expect(warehouse2).toBeFocused();
  await expect(warehouse1).toBeVisible();
  await expect(warehouseChip).toContainText('1 overdue');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table.getByRole('link', { name: 'SHP-2104' })).toBeVisible();

  await warehouse2.click();
  await expect(page).toHaveURL(/q=SHP-21&pageSize=2&overdue=true$/);
  await expect(warehouse2).toHaveAttribute('aria-pressed', 'false');
  await expect(warehouseChip).toHaveCount(0);
});

test('uses global priority counts to switch the paginated list and restore filters from the URL', async ({ page }) => {
  await page.goto('/?q=SHP-21&pageSize=2&page=2');
  const counters = page.getByRole('group', { name: 'Delivery priorities (UTC+3)' });
  const overdue = counters.getByRole('button', { name: 'Overdue 1' });
  const today = counters.getByRole('button', { name: /^Due today/ });
  await overdue.press('Enter');
  await expect(page).toHaveURL(/q=SHP-21&pageSize=2&overdue=true$/);
  await expect(overdue).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('table').getByRole('link', { name: 'SHP-2104' })).toBeVisible();

  const response = page.waitForResponse((result) => new URL(result.url()).searchParams.get('dueToday') === 'true'
    && result.url().includes('/api/shipments?'));
  await today.click();
  const { total, summary } = await (await response).json();
  expect(total).toBe(summary.priority.dueToday);
  await expect(page).toHaveURL(/q=SHP-21&pageSize=2&dueToday=true$/);
  await expect(today).toHaveAttribute('aria-pressed', 'true');
  await expect(today).toHaveText(`Due today ${total}`);
  await expect(overdue).toHaveAttribute('aria-pressed', 'false');

  await page.reload();
  await expect(today).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Remove Due today' }).click();
  await expect(today).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByLabel('Shipments pagination')).toContainText('1 – 2 of 4');
});

test.describe('delivery dates in a Turkish browser locale', () => {
  test.use({ locale: 'tr-TR', timezoneId: 'America/Los_Angeles', viewport: { width: 390, height: 844 } });

  test('shows typed and selected dates consistently while keeping ISO days in the URL', async ({ page }) => {
    await page.goto('/?deliveryFrom=2026-12-01');
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
    const from = page.getByRole('textbox', { name: 'Delivery from (UTC+3)', exact: true });
    const to = page.getByRole('textbox', { name: 'Delivery to (UTC+3)', exact: true });
    await expect(from).toHaveValue('01.12.2026');
    await expect(to).toHaveAttribute('placeholder', 'DD.MM.YYYY');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await to.fill('31.02.2026');
    await page.getByRole('button', { name: 'Apply delivery filters' }).click();
    await expect(page.getByText('Enter a valid date as DD.MM.YYYY.', { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/deliveryFrom=2026-12-01$/);

    await to.clear();
    await page.getByRole('button', { name: 'Open delivery start calendar' }).click();
    await page.getByRole('button', { name: '2 December 2026', exact: true }).click();
    await expect(from).toHaveValue('02.12.2026');
    await page.getByRole('button', { name: 'Apply delivery filters' }).click();
    await expect(page).toHaveURL(/deliveryFrom=2026-12-02$/);
    await expect(page.getByRole('button', { name: 'Remove From 02.12.2026' })).toBeVisible();
  });
});

test('updates filtered totals when a shipment is archived and restored', async ({ page }) => {
  await page.goto('/?status=DELAYED');
  const list = page.getByRole('region', { name: 'Shipment list' });
  const shipment = list.getByRole('link', { name: 'SHP-2104' });
  const pagination = page.getByLabel('Shipments pagination');
  const scope = page.getByRole('group', { name: 'Shipment archive filter' });
  await expect(pagination).toContainText('1 – 1 of 1');
  await shipment.click();
  await page.getByRole('button', { name: 'Archive shipment' }).click();
  await expect(page.getByText('Shipment archived. Restore it to make changes.')).toBeVisible();
  await page.getByRole('link', { name: 'Back to shipments' }).click();
  await expect(pagination).toContainText('0 of 0');

  await scope.getByRole('button', { name: 'Archived' }).click();
  await expect(pagination).toContainText('1 – 1 of 1');
  await shipment.click();
  await expect(page.getByText('From In transit to Delayed', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Restore shipment' }).click();
  await expect(page.getByText('Shipment restored.')).toBeVisible();
  await page.getByRole('link', { name: 'Back to shipments' }).click();
  await expect(pagination).toContainText('0 of 0');
  await scope.getByRole('button', { name: 'Active' }).click();
  await expect(pagination).toContainText('1 – 1 of 1');
  await expect(shipment).toBeVisible();
});
