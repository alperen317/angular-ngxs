import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideStore } from '@ngxs/store';

import type { Shipment } from '../shipment.model';
import { ShipmentsState } from '../state/shipments.state';
import { ShipmentsPage } from './shipments-page';

const delivered: Shipment = {
  id: 'shipment-2',
  trackingNumber: 'SHP-2102',
  originWarehouseId: 'warehouse-1',
  destinationCity: 'Bursa',
  estimatedDeliveryAt: '2026-12-01T12:00:00Z',
  status: 'DELIVERED',
};

describe('ShipmentsPage', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ShipmentsPage],
      providers: [
        provideRouter([{ path: '', component: ShipmentsPage }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideStore([ShipmentsState]),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('creates the list page', () => {
    const fixture = TestBed.createComponent(ShipmentsPage);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('renders a shipment after the add button dispatches an action', async () => {
    const fixture = TestBed.createComponent(ShipmentsPage);
    await TestBed.inject(Router).navigateByUrl('/');
    fixture.detectChanges();
    http.expectOne('/api/shipments').flush({ items: [], total: 0 });
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    const addButton = compiled.querySelector<HTMLButtonElement>('button')!;

    expect(compiled.querySelector('h1')?.textContent).toBe('Shipments');
    expect(compiled.querySelector('li')).toBeNull();
    expect(addButton.disabled).toBeFalse();

    addButton.click();
    fixture.detectChanges();

    expect(compiled.querySelector('li')?.textContent).toContain('SHP-1001');
    expect(addButton.disabled).toBeTrue();
  });

  it('initializes the filter from the URL and clears only the status parameter', async () => {
    const fixture = TestBed.createComponent(ShipmentsPage);
    const router = TestBed.inject(Router);
    const compiled = fixture.nativeElement as HTMLElement;

    await router.navigateByUrl('/?status=DELIVERED&source=demo');
    fixture.detectChanges();
    expect(compiled.querySelector('[aria-pressed="true"]')?.textContent?.trim()).toBe('Delivered');
    expect(compiled.querySelector('.shipments-list')?.textContent).toContain('Loading shipments');

    const inTransit: Shipment = {
      ...delivered,
      id: 'shipment-3',
      trackingNumber: 'SHP-2103',
      status: 'IN_TRANSIT',
    };
    http.expectOne({ method: 'GET', url: '/api/shipments?status=DELIVERED' }).flush({
      items: [delivered],
      total: 1,
    });
    fixture.detectChanges();
    expect(compiled.querySelector('.shipments-list')?.textContent).toContain('SHP-2102');
    expect(compiled.querySelector('.shipments-list')?.textContent).not.toContain('SHP-2103');

    const allButton = compiled.querySelector<HTMLButtonElement>('.shipment-filters button')!;
    allButton.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(router.url).toBe('/?source=demo');
    expect(allButton.getAttribute('aria-pressed')).toBe('true');
    http.expectOne({ method: 'GET', url: '/api/shipments' }).flush({
      items: [delivered, inTransit],
      total: 2,
    });
    fixture.detectChanges();
    expect(compiled.querySelector('.shipments-list')?.textContent).toContain('SHP-2103');
  });

  it('debounces typing and combines the final query with the selected status', fakeAsync(() => {
    const fixture = TestBed.createComponent(ShipmentsPage);
    const router = TestBed.inject(Router);
    void router.navigateByUrl('/?status=IN_TRANSIT');
    tick();
    http.expectOne('/api/shipments?status=IN_TRANSIT').flush({ items: [], total: 0 });
    fixture.detectChanges();

    const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      'input[type="search"]',
    )!;
    input.value = 'an';
    input.dispatchEvent(new Event('input'));
    tick(150);
    input.value = 'ankara';
    input.dispatchEvent(new Event('input'));
    tick(299);

    http.expectNone((request) => request.url === '/api/shipments');
    tick(1);

    expect(router.url).toBe('/?status=IN_TRANSIT&q=ankara');
    http.expectOne('/api/shipments?status=IN_TRANSIT&q=ankara').flush({ items: [], total: 0 });
  }));

  it('loads the last available page when the URL points beyond the results', async () => {
    const fixture = TestBed.createComponent(ShipmentsPage);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/?page=9&pageSize=2&source=demo');
    fixture.detectChanges();

    http.expectOne('/api/shipments?page=9&pageSize=2').flush({
      items: [],
      total: 4,
      page: 9,
      pageSize: 2,
    });
    await fixture.whenStable();

    const params = router.parseUrl(router.url).queryParams;
    expect(params['page']).toBe('2');
    expect(params['pageSize']).toBe('2');
    expect(params['source']).toBe('demo');
    http.expectOne('/api/shipments?page=2&pageSize=2').flush({
      items: [delivered],
      total: 4,
      page: 2,
      pageSize: 2,
    });
  });
});
