import { TestBed } from '@angular/core/testing';
import { provideStore, Store } from '@ngxs/store';

import type { Shipment } from '../shipment.model';
import { ShipmentsState } from './shipments.state';

describe('ShipmentsState.items', () => {
  it('exposes the initial list and updates when the store changes', () => {
    TestBed.configureTestingModule({
      providers: [provideStore([ShipmentsState])],
    });
    const store = TestBed.inject(Store);
    const items = store.selectSignal(ShipmentsState.items);

    expect(store.selectSnapshot(ShipmentsState.items)).toEqual([]);
    expect(items()).toEqual([]);

    const shipment: Shipment = {
      id: 'shipment-1',
      trackingNumber: 'SHP-1001',
      originWarehouseId: 'warehouse-1',
      destinationCity: 'Ankara',
      estimatedDeliveryAt: '2026-12-01T09:00:00Z',
      status: 'IN_TRANSIT',
    };
    store.reset({ ...store.snapshot(), shipments: { items: [shipment] } });

    expect(items()).toEqual([shipment]);
  });
});
