import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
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

  it('retains the form after a failed save and reloads the current page after a retry', async () => {
    const fixture = TestBed.createComponent(ShipmentsPage);
    await TestBed.inject(Router).navigateByUrl('/?q=ankara&page=2&pageSize=2');
    fixture.detectChanges();
    const listUrl = '/api/shipments?q=ankara&page=2&pageSize=2';
    http.expectOne(listUrl).flush({ items: [], total: 3, page: 2, pageSize: 2 });
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    compiled.querySelector<HTMLButtonElement>('.shipment-controls button')!.click();
    fixture.detectChanges();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const warehouse = await loader.getHarness(MatSelectHarness.with({
      selector: '[formControlName="originWarehouseId"]',
    }));
    await warehouse.clickOptions({ text: 'Warehouse 1' });
    const city = compiled.querySelector<HTMLInputElement>('input[formControlName="destinationCity"]')!;
    city.value = 'Ankara';
    city.dispatchEvent(new Event('input'));
    const [deliveryDay, deliveryTime] = new Date(Date.now() + 86_400_000).toISOString().slice(0, 16).split('T');
    const date = compiled.querySelector<HTMLInputElement>('[formControlName="deliveryDate"]')!;
    const time = compiled.querySelector<HTMLInputElement>('[formControlName="deliveryTime"]')!;
    date.value = deliveryDay.split('-').reverse().join('.');
    date.dispatchEvent(new Event('input'));
    time.value = deliveryTime;
    time.dispatchEvent(new Event('input'));
    const expectedDelivery = new Date(`${deliveryDay}T${deliveryTime}+03:00`).toISOString();
    const submit = compiled.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    submit.click();
    fixture.detectChanges();
    expect(submit.disabled).toBeTrue();
    const first = http.expectOne({ method: 'POST', url: '/api/shipments' });
    expect(first.request.body.estimatedDeliveryAt).toBe(expectedDelivery);
    first.flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('could not be created');
    expect(city.value).toBe('Ankara');
    expect(submit.disabled).toBeFalse();

    submit.click();
    const created: Shipment = {
      ...delivered,
      id: 'shipment-new',
      trackingNumber: 'SHP-20501',
      destinationCity: 'Ankara',
      status: 'PREPARING',
    };
    http.expectOne({ method: 'POST', url: '/api/shipments' }).flush({ ...created, history: [] });
    http.expectOne({ method: 'GET', url: listUrl }).flush({ items: [created], total: 4 });
    fixture.detectChanges();
    expect(compiled.querySelector('.shipment-create form')).toBeNull();
    expect(compiled.querySelector('.shipment-created a')?.textContent).toContain('SHP-20501');
    expect(compiled.querySelector('.shipments-list')?.textContent).toContain('SHP-20501');
  });

  it('initializes the filter from the URL and clears only the status parameter', async () => {
    const fixture = TestBed.createComponent(ShipmentsPage);
    const router = TestBed.inject(Router);
    const compiled = fixture.nativeElement as HTMLElement;

    await router.navigateByUrl('/?status=DELIVERED&source=demo');
    fixture.detectChanges();
    compiled.querySelector<HTMLButtonElement>('[aria-controls="shipment-filter-panel"]')!.click();
    fixture.detectChanges();
    expect(compiled.querySelector('.shipment-filters [aria-pressed="true"]')?.textContent?.trim())
      .toBe('Delivered');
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

  it('applies delivery filters from the URL and clears them without changing the search or scope', async () => {
    const fixture = TestBed.createComponent(ShipmentsPage);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/?archived=true&q=ankara&warehouseId=warehouse-1&deliveryFrom=2026-12-01&deliveryTo=2026-12-03&overdue=true&page=2&pageSize=2');
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    compiled.querySelector<HTMLButtonElement>('[aria-controls="shipment-filter-panel"]')!.click();
    fixture.detectChanges();
    const from = compiled.querySelector<HTMLInputElement>('[formControlName="deliveryFrom"]')!;
    expect(from.value).toBe('01.12.2026');
    expect(compiled.querySelector('.delivery-filter-actions [aria-pressed]')?.getAttribute('aria-pressed'))
      .toBe('true');
    const filtered = http.expectOne((request) => request.params.get('overdue') === 'true');
    expect(filtered.request.params.get('warehouseId')).toBe('warehouse-1');
    expect(filtered.request.params.get('deliveryFrom')).toBe('2026-12-01');
    expect(filtered.request.params.get('deliveryTo')).toBe('2026-12-03');
    expect(filtered.request.params.get('page')).toBe('2');
    filtered.flush({ items: [], total: 4 });

    compiled.querySelector<HTMLButtonElement>('.delivery-filter-actions button:last-child')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(from.value).toBe('');
    expect(router.parseUrl(router.url).queryParams).toEqual({
      archived: 'true', q: 'ankara', pageSize: '2',
    });
    http.expectOne('/api/shipments?archived=true&q=ankara&pageSize=2').flush({ items: [], total: 0 });
  });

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
