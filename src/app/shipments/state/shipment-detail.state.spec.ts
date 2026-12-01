import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideStore, Store } from '@ngxs/store';

import type { Shipment } from '../shipment.model';
import { LoadShipmentDetail } from './shipment-detail.actions';
import { ShipmentDetailState } from './shipment-detail.state';

const shipment: Shipment = {
  id: 'shipment-102',
  trackingNumber: 'SHP-2102',
  originWarehouseId: 'warehouse-1',
  destinationCity: 'Bursa',
  estimatedDeliveryAt: '2026-12-01T12:00:00Z',
  status: 'DELIVERED',
};

describe('ShipmentDetailState', () => {
  let store: Store;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideStore([ShipmentDetailState]),
      ],
    });
    store = TestBed.inject(Store);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('cancels an older detail request when a different shipment opens', () => {
    store.dispatch(new LoadShipmentDetail('shipment-101'));
    const previous = http.expectOne('/api/shipments/shipment-101');

    store.dispatch(new LoadShipmentDetail(shipment.id));
    expect(previous.cancelled).toBeTrue();
    expect(store.selectSnapshot(ShipmentDetailState.view)).toEqual({
      id: shipment.id,
      shipment: null,
      loadStatus: 'loading',
    });

    http.expectOne({ method: 'GET', url: '/api/shipments/shipment-102' }).flush(shipment);
    expect(store.selectSnapshot(ShipmentDetailState.view)).toEqual({
      id: shipment.id,
      shipment,
      loadStatus: 'success',
    });
  });

  it('distinguishes a missing shipment from a transient error and supports retry', () => {
    const onError = jasmine.createSpy('onError');
    store.dispatch(new LoadShipmentDetail('missing')).subscribe({ error: onError });
    http.expectOne('/api/shipments/missing').flush(null, { status: 404, statusText: 'Not Found' });
    expect(store.selectSnapshot(ShipmentDetailState.view).loadStatus).toBe('not-found');

    store.dispatch(new LoadShipmentDetail(shipment.id)).subscribe({ error: onError });
    http.expectOne('/api/shipments/shipment-102').flush(null, { status: 503, statusText: 'Unavailable' });
    expect(store.selectSnapshot(ShipmentDetailState.view).loadStatus).toBe('error');

    store.dispatch(new LoadShipmentDetail(shipment.id));
    http.expectOne('/api/shipments/shipment-102').flush(shipment);
    expect(store.selectSnapshot(ShipmentDetailState.view).shipment).toEqual(shipment);
    expect(onError).toHaveBeenCalledTimes(2);
  });
});
