import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActionStatus, Store, provideStore } from '@ngxs/store';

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
});
