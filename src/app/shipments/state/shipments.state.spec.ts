import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideStore, Store } from '@ngxs/store';

import type { Shipment } from '../shipment.model';
import { AddShipment, LoadShipments, SetStatusFilter } from './shipments.actions';
import { ShipmentsState } from './shipments.state';

const shipment: Shipment = {
  id: 'shipment-1',
  trackingNumber: 'SHP-1001',
  originWarehouseId: 'warehouse-1',
  destinationCity: 'Ankara',
  estimatedDeliveryAt: '2026-12-01T09:00:00Z',
  status: 'IN_TRANSIT',
};

describe('ShipmentsState.items', () => {
  it('exposes the initial list and updates when the store changes', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideStore([ShipmentsState])],
    });
    const store = TestBed.inject(Store);
    const items = store.selectSignal(ShipmentsState.items);

    expect(store.selectSnapshot(ShipmentsState.items)).toEqual([]);
    expect(items()).toEqual([]);

    store.reset({
      ...store.snapshot(),
      shipments: { items: [shipment], total: 1, selectedStatus: null, loadStatus: 'idle' },
    });

    expect(items()).toEqual([shipment]);
  });
});

describe('SetStatusFilter', () => {
  it('filters the visible list while preserving the original items', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideStore([ShipmentsState])],
    });
    const store = TestBed.inject(Store);
    const delivered: Shipment = { ...shipment, id: 'shipment-2', status: 'DELIVERED' };
    store.dispatch(new AddShipment(shipment));
    store.dispatch(new AddShipment(delivered));
    const originalItems = store.selectSnapshot(ShipmentsState.items);

    store.dispatch(new SetStatusFilter('DELIVERED'));
    expect(store.selectSnapshot(ShipmentsState.visibleItems)).toEqual([delivered]);
    expect(store.selectSnapshot(ShipmentsState.items)).toBe(originalItems);

    store.dispatch(new SetStatusFilter(null));
    expect(store.selectSnapshot(ShipmentsState.visibleItems)).toBe(originalItems);
  });
});

describe('AddShipment', () => {
  it('appends a shipment once without mutating the previous list', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideStore([ShipmentsState])],
    });
    const store = TestBed.inject(Store);
    const initialItems = store.selectSnapshot(ShipmentsState.items);

    store.dispatch(new AddShipment(shipment));
    store.dispatch(new AddShipment(shipment));

    expect(initialItems).toEqual([]);
    expect(store.selectSnapshot(ShipmentsState.items)).toEqual([shipment]);
  });
});

describe('LoadShipments', () => {
  let store: Store;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideStore([ShipmentsState])],
    });
    store = TestBed.inject(Store);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('cancels the previous load and stores only the latest filtered result', () => {
    store.dispatch(new SetStatusFilter('DELIVERED'));
    store.dispatch(new LoadShipments('DELIVERED', 'bursa'));
    const previous = http.expectOne({ method: 'GET', url: '/api/shipments?status=DELIVERED&q=bursa' });

    store.dispatch(new SetStatusFilter('IN_TRANSIT'));
    store.dispatch(new LoadShipments('IN_TRANSIT', 'ankara', 2, 2));

    expect(previous.cancelled).toBeTrue();
    expect(store.selectSnapshot(ShipmentsState.loadStatus)).toBe('loading');
    const request = http.expectOne({
      method: 'GET',
      url: '/api/shipments?status=IN_TRANSIT&q=ankara&page=2&pageSize=2',
    });
    request.flush({ items: [shipment], total: 3, page: 2, pageSize: 2 });

    expect(store.selectSnapshot(ShipmentsState.loadStatus)).toBe('success');
    expect(store.selectSnapshot(ShipmentsState.items)).toEqual([shipment]);
    expect(store.selectSnapshot(ShipmentsState.total)).toBe(3);
    expect(store.selectSnapshot(ShipmentsState.selectedStatus)).toBe('IN_TRANSIT');
    expect(store.selectSnapshot(ShipmentsState.visibleItems)).toEqual([shipment]);
  });

  it('preserves the previous items when loading fails and allows a retry', () => {
    store.dispatch(new AddShipment(shipment));
    const failure = jasmine.createSpy('failure');
    store.dispatch(new LoadShipments(null)).subscribe({ error: failure });
    http.expectOne('/api/shipments').flush(null, { status: 503, statusText: 'Unavailable' });

    expect(failure).toHaveBeenCalledTimes(1);
    expect(store.selectSnapshot(ShipmentsState.loadStatus)).toBe('error');
    expect(store.selectSnapshot(ShipmentsState.items)).toEqual([shipment]);

    store.dispatch(new LoadShipments(null));
    expect(store.selectSnapshot(ShipmentsState.loadStatus)).toBe('loading');
    http.expectOne('/api/shipments').flush({ items: [], total: 0 });

    expect(store.selectSnapshot(ShipmentsState.loadStatus)).toBe('success');
    expect(store.selectSnapshot(ShipmentsState.items)).toEqual([]);
  });
});
