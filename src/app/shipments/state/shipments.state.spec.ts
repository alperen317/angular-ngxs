import { TestBed } from '@angular/core/testing';
import { provideStore, Store } from '@ngxs/store';

import type { Shipment } from '../shipment.model';
import { AddShipment, SetStatusFilter } from './shipments.actions';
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
      providers: [provideStore([ShipmentsState])],
    });
    const store = TestBed.inject(Store);
    const items = store.selectSignal(ShipmentsState.items);

    expect(store.selectSnapshot(ShipmentsState.items)).toEqual([]);
    expect(items()).toEqual([]);

    store.reset({ ...store.snapshot(), shipments: { items: [shipment], selectedStatus: null } });

    expect(items()).toEqual([shipment]);
  });
});

describe('SetStatusFilter', () => {
  it('filters the visible list while preserving the original items', () => {
    TestBed.configureTestingModule({
      providers: [provideStore([ShipmentsState])],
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
      providers: [provideStore([ShipmentsState])],
    });
    const store = TestBed.inject(Store);
    const initialItems = store.selectSnapshot(ShipmentsState.items);

    store.dispatch(new AddShipment(shipment));
    store.dispatch(new AddShipment(shipment));

    expect(initialItems).toEqual([]);
    expect(store.selectSnapshot(ShipmentsState.items)).toEqual([shipment]);
  });
});
