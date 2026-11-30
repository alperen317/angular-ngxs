import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { App } from './app';
import { appConfig } from './app.config';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: appConfig.providers,
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('renders a shipment after the add button dispatches an action', () => {
    const fixture = TestBed.createComponent(App);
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
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const compiled = fixture.nativeElement as HTMLElement;

    await router.navigateByUrl('/?status=DELIVERED&source=demo');
    fixture.detectChanges();
    expect(compiled.querySelector('[aria-pressed="true"]')?.textContent?.trim()).toBe('Delivered');

    const allButton = compiled.querySelector<HTMLButtonElement>('.shipment-filters button')!;
    allButton.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(router.url).toBe('/?source=demo');
    expect(allButton.getAttribute('aria-pressed')).toBe('true');
  });
});
