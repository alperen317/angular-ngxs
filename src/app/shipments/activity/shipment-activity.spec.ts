import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActionStatus, Store, provideStore } from '@ngxs/store';

import { LoadShipmentDetail, UpdateShipmentStatus } from '../state/shipment-detail.actions';
import { ShipmentDetailState } from '../state/shipment-detail.state';
import { LoadShipments } from '../state/shipments.actions';
import { ShipmentsState } from '../state/shipments.state';
import { ShipmentActivity, withShipmentActivity } from './shipment-activity';

describe(ShipmentActivity.name, () => {
  let store: Store;
  let http: HttpTestingController;
  let activity: ShipmentActivity;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideStore([ShipmentsState, ShipmentDetailState], withShipmentActivity()),
      ],
    });
    store = TestBed.inject(Store);
    http = TestBed.inject(HttpTestingController);
    activity = TestBed.inject(ShipmentActivity);
  });

  afterEach(() => http.verify());

  it('captures the initial snapshot and distinguishes canceled and successful searches', () => {
    const firstSearch = new LoadShipments(null, 'Ankara');
    store.dispatch(firstSearch);
    const firstRequest = http.expectOne('/api/shipments?q=Ankara');

    expect(activity.entries()[0]).toEqual(jasmine.objectContaining({
      status: ActionStatus.Dispatched,
      before: { loadStatus: 'idle', total: 0, trackingNumbers: '' },
      after: null,
    }));

    const secondSearch = new LoadShipments(null, 'Bursa');
    store.dispatch(secondSearch);
    const secondRequest = http.expectOne('/api/shipments?q=Bursa');
    expect(firstRequest.cancelled).toBeTrue();
    secondRequest.flush({ items: [], total: 0, page: 1, pageSize: 10 });

    const [latest, canceled] = activity.entries();
    expect(latest.payload).toBe(secondSearch);
    expect(latest.status).toBe(ActionStatus.Successful);
    expect(latest.after?.['loadStatus']).toBe('success');
    expect(latest.duration).toBeGreaterThanOrEqual(0);
    expect(canceled.payload).toBe(firstSearch);
    expect(canceled.status).toBe(ActionStatus.Canceled);
  });

  it('records the HTTP error and the resulting list state', () => {
    store.dispatch(new LoadShipments(null)).subscribe({ error: () => {} });
    http.expectOne('/api/shipments').flush(null, { status: 503, statusText: 'Unavailable' });

    const [failure] = activity.entries();
    expect(failure.status).toBe(ActionStatus.Errored);
    expect(failure.error).toBe('HTTP 503');
    expect(failure.after?.['loadStatus']).toBe('error');
  });

  it('links the automatic detail reload to the exact rejected status save', () => {
    const id = 'shipment-101';
    const detail = { id, status: 'IN_TRANSIT', version: 1 };
    const path = `/api/shipments/${id}`;
    store.dispatch(new LoadShipmentDetail(id));
    http.expectOne({ method: 'GET', url: path }).flush(detail);

    const saveRejected = jasmine.createSpy('saveRejected');
    store.dispatch(new UpdateShipmentStatus(id, 'DELIVERED', 1)).subscribe({ error: saveRejected });
    http.expectOne({ method: 'PATCH', url: `${path}/status` })
      .flush(null, { status: 409, statusText: 'Conflict' });

    const [pendingReload, pendingSave] = activity.entries();
    expect(pendingReload.causedBy).toBe(pendingSave.id);
    expect(pendingReload.status).toBe(ActionStatus.Dispatched);
    expect(pendingReload.payload).toEqual({ id, operation: 'status', trigger: 'HTTP 409' });
    expect(saveRejected).not.toHaveBeenCalled();
    http.expectOne({ method: 'GET', url: path }).flush({ ...detail, version: 2 });

    const [reload, save] = activity.entries();
    expect(reload.status).toBe(ActionStatus.Successful);
    expect(reload.before['version']).toBe(1);
    expect(reload.after?.['version']).toBe(2);
    expect(save.status).toBe(ActionStatus.Errored);
    expect(save.error).toBe('HTTP 409');
    expect(saveRejected).toHaveBeenCalled();
  });
});
