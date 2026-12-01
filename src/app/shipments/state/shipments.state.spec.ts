import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideStore, Store } from '@ngxs/store';

import type { CreateShipmentInput, Shipment, ShipmentDetail } from '../shipment.model';
import { CreateShipment, LoadShipments, SetStatusFilter } from './shipments.actions';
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
      shipments: { ...store.snapshot().shipments, items: [shipment], total: 1 },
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
    store.reset({
      ...store.snapshot(),
      shipments: { ...store.snapshot().shipments, items: [shipment, delivered], total: 2 },
    });
    const originalItems = store.selectSnapshot(ShipmentsState.items);

    store.dispatch(new SetStatusFilter('DELIVERED'));
    expect(store.selectSnapshot(ShipmentsState.visibleItems)).toEqual([delivered]);
    expect(store.selectSnapshot(ShipmentsState.items)).toBe(originalItems);

    store.dispatch(new SetStatusFilter(null));
    expect(store.selectSnapshot(ShipmentsState.visibleItems)).toBe(originalItems);
  });
});

describe('CreateShipment', () => {
  it('makes one request while saving and keeps the server detail as the result', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideStore([ShipmentsState])],
    });
    const store = TestBed.inject(Store);
    const http = TestBed.inject(HttpTestingController);
    const input: CreateShipmentInput = {
      originWarehouseId: shipment.originWarehouseId,
      destinationCity: shipment.destinationCity,
      estimatedDeliveryAt: shipment.estimatedDeliveryAt,
    };
    const created: ShipmentDetail = { ...shipment, status: 'PREPARING', version: 1, history: [] };

    store.dispatch(new CreateShipment(input));
    store.dispatch(new CreateShipment(input));
    expect(store.selectSnapshot(ShipmentsState.creation)).toEqual({ status: 'saving' });
    const request = http.expectOne({ method: 'POST', url: '/api/shipments' });
    expect(request.request.body).toEqual(input);
    request.flush(created, { status: 201, statusText: 'Created' });

    expect(store.selectSnapshot(ShipmentsState.creation)).toEqual({ status: 'success', shipment: created });
    expect(store.selectSnapshot(ShipmentsState.items)).toEqual([]);
    http.verify();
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

  it('clears previous rows and totals when loading the other archive scope', () => {
    store.dispatch(new LoadShipments(null));
    http.expectOne('/api/shipments').flush({ items: [shipment], total: 1 });

    store.dispatch(new LoadShipments('DELIVERED', 'bursa', 1, 10, true));
    expect(store.selectSnapshot(ShipmentsState.archived)).toBeTrue();
    expect(store.selectSnapshot(ShipmentsState.items)).toEqual([]);
    expect(store.selectSnapshot(ShipmentsState.total)).toBe(0);
    const request = http.expectOne('/api/shipments?archived=true&status=DELIVERED&q=bursa');
    const archived: Shipment = { ...shipment, status: 'DELIVERED' };
    request.flush({ items: [archived], total: 1, page: 1, pageSize: 10 });
    expect(store.selectSnapshot(ShipmentsState.items)).toEqual([archived]);
    expect(store.selectSnapshot(ShipmentsState.total)).toBe(1);
  });

  it('preserves the previous items when loading fails and allows a retry', () => {
    store.reset({
      ...store.snapshot(),
      shipments: { ...store.snapshot().shipments, items: [shipment], total: 1 },
    });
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
