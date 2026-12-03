# Angular NGXS

A shipment tracking demo built with Angular Material, NGXS, RxJS, NestJS, and
SQLite. Each development step is a focused, independently verifiable commit.

## Quick start

Use a compatible Node.js release such as 20.19+ (20.x), 22.12+ (22.x), or
24.x. From a fresh checkout, install both packages from their lockfiles.

```sh
npm ci
npm --prefix backend ci
```

Run NestJS in one terminal and Angular in another, both from the repository root.

```sh
npm --prefix backend start
```

```sh
npm start
```

Open [the shipment list](http://localhost:4200/). Angular forwards `/api` to
NestJS on port `3001`. The backend creates its local SQLite file on first
start and seeds 100 shipments by default. To run beside another checkout,
set the same `SHIPMENTS_API_PORT` in both terminals and start Angular with
`npm start -- --port 4311` or another available port.

See [the two-minute NGXS demo](#step-41-run-the-demo-from-a-clean-checkout)
and [verification commands](#verification).

## Step 1: Angular setup

The standalone project uses Angular 20 and Angular CLI 20.3.43. This step sets up
Angular Router, SCSS, and the starter tests.

```sh
npm ci
npm start
```

The development server runs at `http://localhost:4200` by default.

## Step 2: Angular Material theme

Angular Material and CDK use matching pinned versions. In `src/styles.scss`,
`mat.theme` generates shared CSS variables for a light Azure palette and standard
density. The page background and text color use these variables.

## Step 3: NGXS root store

The root store was initially registered with `provideStore([])` in
`src/app/app.config.ts`. NGXS state checks are enabled in development mode.

## Step 4: Redux DevTools

Install the [Redux DevTools browser extension](https://github.com/reduxjs/redux-devtools/tree/main/extension)
and open its Redux panel on the development server. Select the **Angular NGXS**
instance to inspect the initial state and subsequent actions. The connection is
disabled in production builds.

## Step 5: Initial shipments state

`ShipmentsState` is registered with `provideStore([ShipmentsState])`. Its
`@State` metadata sets the store key to `shipments` and initializes an empty
list. At this step, the **State** tab shows
`{ "shipments": { "items": [] } }`.

## Step 6: Shipments selector

`ShipmentsState.items` is a read-only view of the shipment list. Use
`store.selectSignal(ShipmentsState.items)` for reactive reads and
`store.selectSnapshot(ShipmentsState.items)` for a one-time read. The selector
test uses `store.reset` to provide test data.

## Step 7: Add a shipment

This step added a temporary sample through `AddShipment`. The state handler
used `patchState` to append it, and the screen read the updated list through
`selectSignal`. Step 33 replaces the sample action with a saved form.

## Step 8: Filter shipments by status

In Redux DevTools, `SetStatusFilter` changes `shipments.selectedStatus`, while
`ShipmentsState.visibleItems` derives the visible list from the original items.
A `null` status means all shipments are shown.

## Step 9: Load shipments over HTTP

This step introduced **Load shipments** using a local JSON fixture.
`LoadShipments` returns the HTTP observable so NGXS can track its completion.
The state moves from `idle` to `loading`, then to `success` or `error`.
Success replaces the list and preserves the active filter. A failed request
keeps the previous list and enables **Retry loading**. Redux DevTools shows
the resulting state when the action settles.

## Step 10: NestJS backend

The backend is a separate Node.js package in `backend/`. Run it in its own
terminal:

```sh
cd backend
npm ci
npm start
```

`GET http://127.0.0.1:3001/api/health` returns `{ "status": "ok" }`.
This checks that the HTTP server is running.

## Step 11: Shipments list endpoint

`GET http://127.0.0.1:3001/api/shipments` returns a JSON object with
`items` and `total`. The NestJS controller delegates to the shipments
service, which initially returned four in-memory records covering all statuses.
Backend tracking numbers start at `SHP-2101`, so the API data is easy to
distinguish from the Angular fixture during integration.

## Step 12: Connect Angular to the shipments API

Start NestJS as shown in Step 10 and run `npm start` at the repository root in
a second terminal.

In the browser's **Network** tab, the request is `GET /api/shipments` on the
Angular development URL. The Angular proxy in `src/proxy.conf.cjs` forwards it
to NestJS on port `3001`. The list now shows backend records such as
`SHP-2101`. The frontend reads `items` from the response.

## Step 13: Store the status filter in the URL

Choose **Delivered** to add `?status=DELIVERED` to the Angular URL. The
filter buttons update the query parameter. The page listens for the change and
dispatches `SetStatusFilter`. The NGXS selector updates the visible rows.

Refreshing a shared URL restores the selected filter. **All** clears the status
parameter and leaves other query parameters in place. An unrecognized status
displays all shipments.

## Step 14: Load shipments on startup

Opening or refreshing the page automatically dispatches `LoadShipments`.
Opening `/?status=DELIVERED` shows delivered shipments as soon as the request
succeeds. **Load shipments** can still refresh the data manually, and
**Retry loading** appears if the first request fails.

In Redux DevTools, `@@INIT` shows the registered defaults. Select
`[Shipments] Set Status Filter` for the filter restored from the URL and
`[Shipments] Load Shipments` for the result of the startup request.

## Step 15: Filter shipments on the server

`GET /api/shipments` accepts one optional `status` value:
`PREPARING`, `IN_TRANSIT`, `DELAYED`, or `DELIVERED`. When the parameter is
omitted, the API returns all shipments. A recognized value filters both
`items` and `total`. Invalid or repeated values return HTTP 400.

```sh
curl "http://127.0.0.1:3001/api/shipments?status=DELIVERED"
```

At this step, Angular still filters the full response in the store selector.

## Step 16: Send the URL filter to the API

Open `/?status=IN_TRANSIT` or click **In transit**. In the browser's
**Network** tab, the request is `GET /api/shipments?status=IN_TRANSIT`.
**All** sends a request without `status`. Filter changes, browser history,
and manual retries load the current selection.

`LoadShipments` carries the requested status and passes it to
`ShipmentsService`. NGXS cancels an unfinished list request when a new
`LoadShipments` action arrives, so a previous response cannot replace
the latest list.

## Step 17: Search shipments on the server

`GET /api/shipments` accepts an optional `q` parameter. It matches part of
a tracking number or destination city without case sensitivity. Leading and
trailing whitespace is ignored. If a status is also supplied, shipments must
match both filters. `total` is the count after filtering.

```sh
curl "http://127.0.0.1:3001/api/shipments?q=ankara"
curl "http://127.0.0.1:3001/api/shipments?q=SHP-2102"
curl "http://127.0.0.1:3001/api/shipments?q=ankara&status=DELIVERED"
```

## Step 18: Search shipments from Angular

Use the search field to find a tracking number or destination city. After
300 ms without typing, the form writes its trimmed value to the URL as `q`.
The current `status` stays in the URL. For example, choosing **In transit**
and typing `ankara` sends `GET /api/shipments?status=IN_TRANSIT&q=ankara`.
Clearing the field removes `q`. Opening a shared URL restores the input and
loads its results.

The form control holds the text while you type. The URL holds the submitted
query. The router dispatches `LoadShipments` and NGXS cancels an older
request if it is still running.

## Step 19: Paginate shipments on the server

`GET /api/shipments` accepts `page` (default `1`) and `pageSize`
(default `10`, maximum `50`). Page numbers are one-based. The API applies
`q` and `status` before slicing the results. The response includes
`items`, `total` for all matches, `page`, and `pageSize`.

```sh
curl "http://127.0.0.1:3001/api/shipments?page=2&pageSize=2"
```

A page past the last result returns an empty `items` array and keeps the
filtered total. Invalid pagination values return HTTP 400.

## Step 20: Connect Angular Material pagination

Open `/?page=2&pageSize=2` to see the second page of the sample data.
The paginator loads after the first successful response. It updates the URL,
and NGXS loads the matching page from the API. Its count uses `total` from the
API response.

Search, status changes, and page-size changes go back to page 1. Opening a
page beyond the last result redirects to the last available page if there
are matching records.

## Step 21: Expose shipment details

`GET /api/shipments/:id` looks up a shipment by the `id` returned in the list.
The response is a single shipment object. An unknown ID returns HTTP 404.

```sh
curl "http://127.0.0.1:3001/api/shipments/shipment-101"
```

## Step 22: View shipment details in Angular

Click a tracking number in the list or open `/shipments/shipment-101` directly.
The route ID triggers `LoadShipmentDetail`. The separate `shipmentDetail`
slice tracks the record and its loading, error, or not-found state. A new
detail request cancels an unfinished request for a previous shipment.

**Back to shipments** keeps the list query parameters, including search,
status, page, and page size. The list and detail pages load through separate
route bundles.

## Step 23: Update shipment status through the API

Send a status and the shipment's current version to `PATCH /api/shipments/:id/status`. On success, the API
returns the updated shipment, and subsequent list and detail requests reflect
the change.

| Current status | Allowed next statuses |
| --- | --- |
| `PREPARING` | `IN_TRANSIT` |
| `IN_TRANSIT` | `DELAYED`, `DELIVERED` |
| `DELAYED` | `IN_TRANSIT`, `DELIVERED` |
| `DELIVERED` | None |

```sh
curl -X PATCH "http://127.0.0.1:3001/api/shipments/shipment-101/status" \
  -H "Content-Type: application/json" \
  -d '{"status":"DELIVERED","version":1}'
```

An invalid status returns HTTP 400, an unknown ID returns HTTP 404, and a
disallowed transition returns HTTP 409.

## Step 24: Change a shipment status from Angular

Open `/shipments/shipment-101`, choose **Delivered**, and click **Save status**.
`UpdateShipmentStatus` sends the PATCH request and records its progress in
`shipmentDetail.savesById`. Going back to the list loads the records again
from the API. Step 36 adds the optimistic display and conflict recovery.

## Step 25: Record shipment status history

The detail and successful PATCH responses include a `history` array.
Every successful status transition records its ID, previous status, new
status, and UTC timestamp. Events appear in the order they were recorded.
Rejected requests leave the current status and history unchanged.

List responses contain shipment summaries.

## Step 26: Show status history in Angular

The shipment detail page displays API history in recorded order with timestamps
shown in UTC+3. A successful PATCH response refreshes the current status and the
timeline together through `shipmentDetail.shipment`. An empty timeline means
the server has recorded no changes for that shipment yet.

## Step 27: Generate mock shipments

The backend seeds 100 shipments by default. The JavaScript generator keeps
the four original examples and fills the remaining slots with predictable
tracking numbers, cities, statuses, and estimated delivery dates. Set
`MOCK_SHIPMENT_COUNT` to a total between 4 and 10,000 before starting the
backend. Use 4 to run the original examples alone.

From the repository root in PowerShell:

```powershell
$env:MOCK_SHIPMENT_COUNT = '500'
npm --prefix backend start
```

Open the Angular list to try pagination, status filters, and city search.
The generated shipments use the same detail and status update endpoints as
the original examples.

## Step 28: Seed mock shipment details

Generated shipments include a status history that ends at the current status.
`SHP-3001` is preparing, `SHP-3002` is in transit,
`SHP-3003` is delayed, and `SHP-3004` is delivered. Estimates and history
timestamps are calculated at backend startup, so delayed shipments are overdue.

The list returns summaries. The detail endpoint returns the timeline, and a
successful status update appends to it.

## Step 29: Start every mock timeline at creation

Every mock shipment, including the four original examples, starts with a
creation event and has a delivery estimate calculated at backend startup.
The creation event has a null `fromStatus` and Angular displays it as
**Created as Preparing**. A shipment still in preparation has only that
event. Later events record each transition up to the current status.

## Step 30: Initialize SQLite

Run `npm --prefix backend run db:init` to create the SQLite schema and seed
the shipment summaries and their histories. The default database file is
`backend/data/shipments.sqlite`. Set `SHIPMENTS_DB_PATH` to use a different
file. Set `MOCK_SHIPMENT_COUNT` before initializing a fresh file to change its
initial size. Re-running initialization preserves the existing data.

## Step 31: Persist API changes in SQLite

Starting the backend opens SQLite and initializes a fresh database automatically.
Search, status filters, and pagination use the shipment table. Detail reads include
history in recorded order. A status update commits the shipment and its new event
in one transaction. Both survive a backend restart.

To try persistence, open a shipment in Angular, save an allowed transition, and
restart the backend with the same `SHIPMENTS_DB_PATH` (or its default). Reload the
detail and inspect `UpdateShipmentStatus` and `LoadShipmentDetail` in Redux DevTools.
To try another seed size, set `MOCK_SHIPMENT_COUNT` with a fresh database path.

## Step 32: Create shipments through the API

`POST /api/shipments` accepts `originWarehouseId` (`warehouse-1` or
`warehouse-2`), `destinationCity`, and a future UTC `estimatedDeliveryAt`.
The API returns HTTP 201 with the new detail, including a generated tracking
number and its initial `PREPARING` event. Invalid input returns HTTP 400.
The shipment and creation event are committed together.

## Step 33: Create shipments from Angular

Use **New shipment** to enter the origin warehouse, destination, and estimated
delivery (UTC+3). The **Create shipment** button dispatches `CreateShipment`.
In Redux DevTools, inspect `shipments.creation.status` as the request moves
through saving, success, or error. On success the page refreshes the active
list query and links to the new detail. A failed request keeps the form open
with its values ready for a retry.

## Step 34: Update shipment details through the API

`PATCH /api/shipments/:id` accepts the current `version` and one or more editable fields:
`destinationCity`, `originWarehouseId`, and `estimatedDeliveryAt`. A changed
estimate must be in the future. The response contains the updated details
and existing status history. An unknown shipment returns HTTP 404.

## Step 35: Edit shipment details from Angular

Open a shipment and select **Edit details**. The form pre-fills the saved
values, displays the estimate in UTC+3, and sends only the changed fields.
In Redux DevTools, inspect `UpdateShipmentDetails` and
`shipmentDetail.detailSavesById`. A successful save refreshes the detail
from the response. On failure the saved detail and the form draft are preserved.

## Step 36: Show status updates optimistically

**Save status** sets `shipmentDetail.pendingStatusesById[shipmentId]` while
PATCH is in flight. The status badge reflects this change immediately. The
saved shipment and its history stay intact until the server responds.

On success the response replaces the saved detail and clears the pending
status. A request failure clears the pending status and keeps the selected
transition ready for retry. On HTTP 409 the page loads the latest detail
automatically. If that reload fails, use **Reload shipment** before retrying.

Throttle the PATCH in the browser's Network panel to see the temporary badge.
In Redux DevTools, inspect `[Shipment Detail] Update Shipment Status` after it
settles to check the confirmed `shipment.status` and cleared pending state.

## Step 37: Archive and restore shipments

The list defaults to **Active**. Choose **Archived** to open the same search,
status filters, and pagination with `archived=true` in the URL. The API applies
this scope before counting and paging.

From detail, choose **Archive shipment** or **Restore shipment**. The
`SetShipmentArchived` action sends `PATCH /api/shipments/:id/archive` with
`{ "archived": true, "version": 1 }` or `{ "archived": false, "version": 2 }`. The detail stays available
with its status and history. Restore an archived shipment to edit its details
or update its status. Repeating the same archive setting with the current
version preserves its timestamp.
SQLite upgrades existing databases in place.

## Step 38: Filter by warehouse, delivery dates, and overdue status

Open **Filters**, select an origin warehouse or an estimated delivery date range, then choose
**Apply delivery filters**. **Overdue only** applies immediately and includes
shipments past their estimated delivery time whose status is not `DELIVERED`.
It can be combined with **In transit**, search, dates, or the archive scope.
Applied filters appear above the results and can be removed individually.

The URL stores `warehouseId`, `deliveryFrom`, `deliveryTo`, and `overdue=true`.
Date bounds use inclusive calendar days in UTC+3. The API applies these
filters before calculating the total and page. Inspect the `delivery` payload
of `[Shipments] Load Shipments` in Redux DevTools.

The date inputs and filter labels use `DD.MM.YYYY`. Delivery times use the
24-hour `HH:mm` format. List and history timestamps use both in UTC+3.
API dates retain their ISO format.

## Step 39: Reject stale shipment writes

Shipment details include a numeric `version`. Send the version from the last
detail response when updating status, editing details, or changing archive
state. Each change advances the version. SQLite checks the expected version
inside the write transaction before changing the shipment or writing history.
Existing databases gain an initial version of 1 on upgrade.

Open the same shipment in two tabs and edit both. Save the first tab, then
try saving the second. The stale write returns HTTP 409. The second tab loads
the latest server data and keeps the form draft. Review the saved values above
the form before submitting the draft again.

## Step 40: Automated API and browser tests

The API suite starts NestJS against a fresh SQLite file for each test.
It covers delivery filters and pagination, data after a server restart,
archiving and restoring, stale writes, transaction rollback, and schema upgrades.

The Playwright suite serves the Angular production build and NestJS from
the same local test server. It covers the create and edit forms, optimistic
status changes with network failure and retry, a two-tab version conflict,
and archive scope totals. Each test uses a temporary database and an
available loopback port.

The test scripts build the required application code before running.
Playwright saves failure traces in `test-results/`.

## Step 41: Run the demo from a clean checkout

Use a fresh SQLite file with four seeded shipments so the same example is
available on each run. On PowerShell, start the backend as follows.

```powershell
$env:SHIPMENTS_DB_PATH = Join-Path ([System.IO.Path]::GetTempPath()) "angular-ngxs-demo-$([guid]::NewGuid()).sqlite"
$env:MOCK_SHIPMENT_COUNT = '4'
npm --prefix backend start
```

On a POSIX shell, use the same settings.

```sh
demo_dir=$(mktemp -d "${TMPDIR:-/tmp}/angular-ngxs-demo.XXXXXX")
SHIPMENTS_DB_PATH="$demo_dir/shipments.sqlite" MOCK_SHIPMENT_COUNT=4 npm --prefix backend start
```

Run `npm start` in a second terminal. Open the browser's Redux panel and
select **Angular NGXS**. The development build connects to the Redux DevTools
extension.

1. **0:00–0:30 · Filter the list.** Open
   [the delayed shipments list](http://localhost:4200/?status=DELAYED&q=Konya).
   `[Shipments] Load Shipments` carries the URL query to the API. Explain how
   the store uses the response's items and total. Open **SHP-2104** in two
   tabs before updating either tab.
2. **0:30–1:10 · Save a status.** In the first tab, choose **In transit** and
   click **Save status**. The badge updates immediately. The history event
   appears after the PATCH succeeds. Show `shipmentDetail.shipment.status`,
   `version`, and `history` in Redux DevTools.
3. **1:10–2:00 · Recover from a conflict.** In the second tab, use **Edit
   details** to change the destination to **Bursa** and save. The old version
   receives HTTP 409. The facts refresh to **In transit**, the draft still says
   **Bursa**, and the server keeps the first tab's update. Review the refreshed
   details before saving the draft again.

The URL holds the filters, the reactive form holds the draft, and NGXS holds
the request state and the last confirmed shipment. NestJS and SQLite enforce
the write rules and persist the result.

## Step 42: Inspect NGXS action lifecycles

In development, open **NGXS Activity** next to **Refresh** on the shipments list.
The panel keeps the last 20 `LoadShipments` and `UpdateShipmentStatus` actions
across navigation. Select an action to inspect its payload, elapsed time, outcome,
and the fields that differ between dispatch and completion. Other actions can
change those fields while requests overlap.

To observe cancellation, throttle the browser network, search for a term, and
wait for its action to show `DISPATCHED`. Change the search while that request is
still pending. The first action should become `CANCELED` and the new request
should become `SUCCESSFUL` when it completes.

## Step 43: Practice NGXS request scenarios

Open **Practice scenarios** in **NGXS Activity** in development.

- **Slow list requests** delays each list request by 1.8 seconds. Start one search and
  change the term while it is pending to observe `CANCELED`.
- **Fail next list request** simulates HTTP 503 for one request. Select **Refresh**,
  inspect `ERRORED`, and use **Retry loading** to recover.
- **Fail next status save** simulates a network error for one status update. Open a
  shipment, choose a new status, and save. Watch the optimistic badge revert.
  Go back to the list and select the failed action. The **During** column shows the
  optimistic `pendingStatus`, and **After** shows that it was cleared.

The simulated failures are intercepted in the browser before reaching the API.
The scenarios reset on page reload.

## Step 44: Read the operations overview

The SQLite list query counts each status and overdue shipments across the same
search, warehouse, delivery, overdue, and archive scope before pagination.
The distribution remains visible when a status is selected. Select a bar to
filter the list, or select it again to clear that status filter.

The API sends the counts in `summary`. `ShipmentsState.operations` composes a
memoized NGXS selector from that summary and calculates the bar percentages.
The overview reads it with `selectSignal`. Paging alone does not change the
distribution.

## Step 45: Inspect a status version conflict

Open the same in-transit shipment in two tabs. In the first tab, save **Delayed**.
In the second tab, keep the original page open and try to save **Delivered**.
The API rejects the stale version with HTTP 409. A warning below the shipment
title reports the rejected save and whether the latest details loaded.

On the second tab, open **NGXS Activity** without leaving the detail page.
Select the failed status save or the linked **Reload Shipment After Conflict**
action. The **Version conflict** sequence links both actions. Compare the sent
version in the save payload with the server version in the reload's **After**
column. **Delivered** remains selected because it is still a valid transition
from **Delayed**. The original save stays errored even when the reload succeeds.

## Step 46: Filter overdue shipments by warehouse

Select a bar in **Overdue by warehouse** to filter the list to that warehouse's
overdue shipments. Select it again to show overdue shipments from all warehouses.
The comparison uses every page and follows the search, status, delivery dates,
and active or archived scope. The warehouse selection does not narrow the chart.

The API returns the grouped counts in `summary.overdueByWarehouse`. The
memoized `ShipmentsState.warehouseOverdueCounts` selector supplies counts.
Both the chart and the list page consume it via
`selectSignal`. The list page uses the same count in the applied warehouse filter.

## Step 47: Preview a bulk shipment draft

Open **Bulk draft** on the shipments page. Add or remove rows, complete their
delivery details, and select **Preview draft**. The typed `FormArray` contains
one group per row and shares its fields and date conversion with the single
shipment form. Editing a row clears the preview. This step keeps the draft in
the component and does not submit requests.

## Step 48: Save a bulk shipment draft

Select **Save shipments** after previewing up to 50 rows. The
`CreateShipmentsBatch` action tracks the save result. The API validates every
row and writes the shipments and their initial history in one SQLite transaction.
On failure the form keeps its values so you can retry.

## Step 49: Add a warehouse and location

Open **Add warehouse** on the shipment list. Save a name and a city, district,
or street address. SQLite stores the warehouse and the shipment forms, warehouse
filter, and overdue chart use the updated catalog. Expand **Existing warehouses**
in the form to add or edit the location of an existing warehouse.

## Step 50: Pin warehouse and destination locations

Use **Choose warehouse on map** in the warehouse form or **Choose destination
on map** in any shipment form. Search for public places and select a result,
click the map, or move the map and use its center. For a pin, reverse geocoding
looks up a nearby place name while preserving the exact selected position. If
there is no result, enter a name for the pin. A destination found by search
can fill the city when the provider returns one. You can also enter the city or
warehouse location manually. SQLite stores the selected address and coordinates.

The demo uses Leaflet and OpenStreetMap tiles. Public-place queries use
Nominatim on explicit submission, through a throttled backend endpoint.
Set `SHIPMENT_GEOCODER_URL` and `SHIPMENT_REVERSE_GEOCODER_URL` to compatible
endpoints for another deployment.
Manual address entry in the shipment and warehouse forms stays local to the
application. Map searches and pin lookups use the configured public provider.

## Shipment location data

Each list item and shipment detail includes its destination address and coordinates
when recorded. Its `originWarehouse` contains the current warehouse name, location,
and coordinates. Older records can still have missing location fields.

## Verification

```sh
npx playwright install chromium
npm test -- --watch=false --browsers=ChromeHeadless
npm run test:api
npm run test:e2e
```

Set `CHROME_BIN` if Karma cannot find the local Chrome executable. Playwright
uses its own Chromium installation.
