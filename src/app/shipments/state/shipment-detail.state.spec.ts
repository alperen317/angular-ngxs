import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideStore, Store } from '@ngxs/store';

import type { Shipment, ShipmentDetail, ShipmentStatusEvent } from '../shipment.model';
import { LoadShipmentDetail, UpdateShipmentDetails, UpdateShipmentStatus } from './shipment-detail.actions';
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
      savesById: {},
      detailSavesById: {},
    });

    http.expectOne({ method: 'GET', url: '/api/shipments/shipment-102' }).flush(shipment);
    expect(store.selectSnapshot(ShipmentDetailState.view)).toEqual({
      id: shipment.id,
      shipment,
      loadStatus: 'success',
      savesById: {},
      detailSavesById: {},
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

  it('applies the returned status and history after a single save', () => {
    const creationEvent: ShipmentStatusEvent = {
      id: 'event-created',
      fromStatus: null,
      toStatus: 'PREPARING',
      changedAt: '2026-12-01T09:00:00Z',
    };
    const existingEvent: ShipmentStatusEvent = {
      id: 'event-1',
      fromStatus: 'PREPARING',
      toStatus: 'IN_TRANSIT',
      changedAt: '2026-12-01T10:00:00Z',
    };
    const inTransit: ShipmentDetail = {
      ...shipment,
      status: 'IN_TRANSIT',
      history: [creationEvent, existingEvent],
    };
    store.dispatch(new LoadShipmentDetail(shipment.id));
    http.expectOne('/api/shipments/shipment-102').flush(inTransit);
    expect(store.selectSnapshot(ShipmentDetailState.view).shipment).toEqual(inTransit);

    store.dispatch(new UpdateShipmentStatus(shipment.id, 'DELIVERED'));
    store.dispatch(new UpdateShipmentStatus(shipment.id, 'DELIVERED'));
    expect(store.selectSnapshot(ShipmentDetailState.saveStatus)).toBe('saving');
    expect(store.selectSnapshot(ShipmentDetailState.view).shipment).toEqual(inTransit);

    const request = http.expectOne({ method: 'PATCH', url: '/api/shipments/shipment-102/status' });
    expect(request.request.body).toEqual({ status: 'DELIVERED' });
    const updated: ShipmentDetail = {
      ...shipment,
      history: [
        creationEvent,
        existingEvent,
        {
          id: 'event-2',
          fromStatus: 'IN_TRANSIT',
          toStatus: 'DELIVERED',
          changedAt: '2026-12-01T11:00:00Z',
        },
      ],
    };
    request.flush(updated);

    expect(store.selectSnapshot(ShipmentDetailState.saveStatus)).toBe('success');
    expect(store.selectSnapshot(ShipmentDetailState.view).shipment).toEqual(updated);
  });

  it('retains the saved data on detail failure and accepts a retry for the same shipment', () => {
    const current: ShipmentDetail = { ...shipment, status: 'IN_TRANSIT', history: [] };
    store.dispatch(new LoadShipmentDetail(shipment.id));
    http.expectOne('/api/shipments/shipment-102').flush(current);

    const changes = { destinationCity: 'Ankara' };
    const onError = jasmine.createSpy('detailsError');
    store.dispatch(new UpdateShipmentDetails(shipment.id, changes)).subscribe({ error: onError });
    store.dispatch(new UpdateShipmentDetails(shipment.id, changes));
    store.dispatch(new UpdateShipmentStatus(shipment.id, 'DELIVERED'));
    expect(store.selectSnapshot(ShipmentDetailState.detailSaveStatus)).toBe('saving');
    expect(store.selectSnapshot(ShipmentDetailState.saveStatus)).toBe('idle');
    http.expectNone('/api/shipments/shipment-102/status');
    const request = http.expectOne({ method: 'PATCH', url: '/api/shipments/shipment-102' });
    expect(request.request.body).toEqual({ destinationCity: 'Ankara' });
    request.flush(null, { status: 503, statusText: 'Unavailable' });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(store.selectSnapshot(ShipmentDetailState.detailSaveStatus)).toBe('error');
    expect(store.selectSnapshot(ShipmentDetailState.view).shipment).toEqual(current);

    store.dispatch(new UpdateShipmentDetails(shipment.id, changes));
    const updated = { ...current, destinationCity: 'Ankara' };
    http.expectOne({ method: 'PATCH', url: '/api/shipments/shipment-102' }).flush(updated);
    expect(store.selectSnapshot(ShipmentDetailState.detailSaveStatus)).toBe('success');
    expect(store.selectSnapshot(ShipmentDetailState.view).shipment).toEqual(updated);
  });

  it('does not show a detail save response for a previously opened shipment', () => {
    store.dispatch(new LoadShipmentDetail(shipment.id));
    http.expectOne('/api/shipments/shipment-102').flush(shipment);
    store.dispatch(new UpdateShipmentDetails(shipment.id, { destinationCity: 'Ankara' }));
    const save = http.expectOne({ method: 'PATCH', url: '/api/shipments/shipment-102' });

    const other: Shipment = { ...shipment, id: 'shipment-101', trackingNumber: 'SHP-2101' };
    store.dispatch(new LoadShipmentDetail(other.id));
    http.expectOne('/api/shipments/shipment-101').flush(other);
    save.flush({ ...shipment, destinationCity: 'Ankara' });

    expect(store.selectSnapshot(ShipmentDetailState.detailSaveStatus)).toBe('idle');
    expect(store.selectSnapshot(ShipmentDetailState.view).shipment).toEqual(other);
  });

  it('reports a conflict without replacing the current shipment', () => {
    const inTransit: Shipment = { ...shipment, status: 'IN_TRANSIT' };
    store.dispatch(new LoadShipmentDetail(shipment.id));
    http.expectOne('/api/shipments/shipment-102').flush(inTransit);

    const onError = jasmine.createSpy('onError');
    store.dispatch(new UpdateShipmentStatus(shipment.id, 'DELIVERED')).subscribe({ error: onError });
    http.expectOne('/api/shipments/shipment-102/status').flush(null, {
      status: 409,
      statusText: 'Conflict',
    });

    expect(store.selectSnapshot(ShipmentDetailState.saveStatus)).toBe('conflict');
    expect(store.selectSnapshot(ShipmentDetailState.view).shipment).toEqual(inTransit);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('keeps a pending save when opening another shipment', () => {
    const inTransit: Shipment = { ...shipment, status: 'IN_TRANSIT' };
    store.dispatch(new LoadShipmentDetail(shipment.id));
    http.expectOne('/api/shipments/shipment-102').flush(inTransit);
    store.dispatch(new UpdateShipmentStatus(shipment.id, 'DELIVERED'));
    const save = http.expectOne('/api/shipments/shipment-102/status');

    const other: Shipment = { ...inTransit, id: 'shipment-101', trackingNumber: 'SHP-2101' };
    store.dispatch(new LoadShipmentDetail(other.id));
    http.expectOne('/api/shipments/shipment-101').flush(other);
    expect(save.cancelled).toBeFalse();
    save.flush(shipment);

    expect(store.selectSnapshot(ShipmentDetailState.saveStatus)).toBe('idle');
    expect(store.selectSnapshot(ShipmentDetailState.view).shipment).toEqual(other);
  });
});
