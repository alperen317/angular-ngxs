import { TestBed } from '@angular/core/testing';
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
});
