import { TestBed } from '@angular/core/testing';
import { Store } from '@ngxs/store';

import { appConfig } from './app.config';

describe('Application store', () => {
  it('provides the root store before any feature state is registered', () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });

    expect(TestBed.inject(Store).snapshot()).toEqual({});
  });
});
