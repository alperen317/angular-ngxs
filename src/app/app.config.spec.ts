import { TestBed } from '@angular/core/testing';
import { Store } from '@ngxs/store';

import { appConfig } from './app.config';

describe('Application store', () => {
  it('registers shipments with an empty item list', () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });

    expect(TestBed.inject(Store).snapshot()).toEqual({
      shipments: {
        items: [],
        total: 0,
        summary: null,
        selectedStatus: null,
        archived: false,
        delivery: {},
        loadStatus: 'idle',
        creation: { status: 'idle' },
        batchCreation: { status: 'idle' },
      },
      shipmentDetail: {
        id: null, shipment: null, loadStatus: 'idle', savesById: {}, detailSavesById: {},
        pendingStatusesById: {},
        archiveSavesById: {},
      },
    });
  });
});
