import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { AfterViewInit, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import type { CircleMarker, Map } from 'leaflet';
import { retry, switchMap, throwError, timer, type Subscription } from 'rxjs';

export interface ChosenLocation {
  readonly address: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly city?: string;
}

interface PickerData {
  readonly title: string;
  readonly initial: ChosenLocation | null;
}

@Component({
  selector: 'app-location-picker-button',
  imports: [MatButtonModule],
  template: `
    <button mat-stroked-button type="button" [disabled]="disabled()" (click)="open()">{{ label() }}</button>
    @if (initial(); as point) {
      <small>{{ point.address || 'Pinned location' }}</small>
    }
  `,
  styles: `:host { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin-block-end: .75rem; }
    small { overflow-wrap: anywhere; }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LocationPickerButton {
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  readonly label = input.required<string>();
  readonly initial = input<ChosenLocation | null>(null);
  readonly disabled = input(false);
  readonly chosen = output<ChosenLocation | null>();

  protected open(): void {
    this.dialog.open<LocationPicker, PickerData, ChosenLocation | null>(LocationPicker, {
      data: { title: this.label(), initial: this.initial() },
      width: '44rem',
      maxWidth: '96vw',
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((result) => {
      if (result !== undefined) this.chosen.emit(result);
    });
  }
}

@Component({
  selector: 'app-location-picker',
  imports: [ReactiveFormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>
      <form class="search" (submit)="$event.preventDefault(); search()">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Search public places</mat-label>
          <input matInput [formControl]="query" maxlength="120" />
        </mat-form-field>
        <button mat-stroked-button type="submit" [disabled]="loading()">Search</button>
      </form>
      @if (loading()) { <p role="status">Searching…</p> }
      @if (message(); as notice) { <p role="status">{{ notice }}</p> }
      @if (results().length) {
        <ul class="results" aria-label="Search results">
          @for (place of results(); track $index) {
            <li><button type="button" (click)="select(place, true)">{{ place.address }}</button></li>
          }
        </ul>
      }
      <p class="hint">Click the map to place a pin, or move the map with the arrow keys and use its center.</p>
      <div #mapSurface class="map" role="region" aria-label="Location map"></div>
      <div class="map-actions">
        <button mat-button type="button" [disabled]="!ready()" (click)="useCenter()">Use map center</button>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>
      </div>
      @if (resolving()) {
        <p class="selection" role="status">Finding the place name…</p>
      } @else if (selection(); as selected) {
        @if (selected.address) {
          <p class="selection" role="status">{{ selected.address }}</p>
        } @else {
          <p class="selection" role="status">No place name available. Enter a label for this pin.</p>
          <mat-form-field appearance="outline" class="pin-label">
            <mat-label>Location name</mat-label>
            <input matInput maxlength="200" [formControl]="pinLabel" />
          </mat-form-field>
        }
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (data.initial) {
        <button mat-button type="button" (click)="dialog.close(null)">Clear pin</button>
      }
      <button mat-button mat-dialog-close type="button">Cancel</button>
      <button mat-flat-button type="button"
        [disabled]="resolving() || (!selection()?.address && !pinLabel.value.trim())"
        (click)="confirm()">Use location</button>
    </mat-dialog-actions>
  `,
  styles: `
    .search, .map-actions { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; }
    .search mat-form-field { flex: 1 1 12rem; min-width: 0; }
    .map { height: clamp(15rem, 42vh, 24rem); background: #e8eef3; border-radius: .5rem; }
    .results { margin: .5rem 0; padding: 0; list-style: none; max-height: 7rem; overflow: auto; }
    .results button { display: block; width: 100%; min-height: 2.5rem; border: 0; padding: .5rem;
      text-align: start; font: inherit; color: var(--mat-sys-on-surface); background: var(--mat-sys-surface-container); cursor: pointer; }
    .results button:hover, .results button:focus-visible { background: var(--mat-sys-primary-container); }
    .hint, .selection { margin-block: .5rem; overflow-wrap: anywhere; }
    .map-actions { justify-content: space-between; }
    .pin-label { width: 100%; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LocationPicker implements AfterViewInit {
  protected readonly data = inject<PickerData>(MAT_DIALOG_DATA);
  protected readonly dialog = inject(MatDialogRef<LocationPicker, ChosenLocation | null>);
  private readonly api = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>('mapSurface');
  private map?: Map;
  private pin?: CircleMarker;
  private lookup?: Subscription;
  private readonly leaflet = () => import('leaflet/dist/leaflet-src.esm.js');
  private drawMarker?: typeof import('leaflet').circleMarker;
  protected readonly ready = signal(false);
  protected readonly query = new FormControl('', { nonNullable: true });
  protected readonly pinLabel = new FormControl('', { nonNullable: true });
  protected readonly selection = signal(this.data.initial);
  protected readonly results = signal<readonly ChosenLocation[]>([]);
  protected readonly loading = signal(false);
  protected readonly resolving = signal(false);
  protected readonly message = signal<string | null>(null);

  async ngAfterViewInit(): Promise<void> {
    const { circleMarker, map: createMap, tileLayer } = await this.leaflet();
    if (this.destroyRef.destroyed) return;
    this.drawMarker = circleMarker;
    const initial = this.data.initial;
    const map = this.map = createMap(this.surface().nativeElement)
      .setView(initial ? [initial.latitude, initial.longitude] : [41.015, 28.979], initial ? 14 : 6);
    tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      maxZoom: 19,
    }).addTo(map);
    map.on('click', ({ latlng }) => this.selectPoint(latlng.lat, latlng.lng));
    if (initial?.address) this.select(initial, false);
    else if (initial) this.selectPoint(initial.latitude, initial.longitude);
    this.dialog.afterOpened().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => map.invalidateSize());
    this.destroyRef.onDestroy(() => map.remove());
    this.ready.set(true);
  }

  protected search(): void {
    const query = this.query.value.trim();
    if (this.loading()) return;
    this.results.set([]);
    if (query.length < 3) {
      this.message.set('Enter at least 3 characters.');
      return;
    }
    this.loading.set(true);
    this.message.set(null);
    this.api.get<ChosenLocation[]>('/api/shipments/places', { params: { q: query } })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (results) => {
          this.results.set(results);
          if (!results.length) this.message.set('No matching places found.');
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.message.set(error instanceof HttpErrorResponse && error.status === 429
            ? 'Wait a moment before searching again.'
            : 'Place search is unavailable. You can still place a pin.');
          this.loading.set(false);
        },
      });
  }

  protected select(location: ChosenLocation, zoom: boolean): void {
    const map = this.map;
    if (!map || !this.drawMarker) return;
    this.lookup?.unsubscribe();
    this.resolving.set(false);
    this.pinLabel.reset();
    const point: [number, number] = [location.latitude, location.longitude];
    this.pin?.remove();
    this.pin = this.drawMarker(point, { radius: 8, color: '#1457a6', fillOpacity: .9 }).addTo(map);
    if (zoom) map.setView(point, 14);
    this.selection.set(location);
  }

  protected useCenter(): void {
    const center = this.map?.getCenter();
    if (center) this.selectPoint(center.lat, center.lng);
  }

  protected confirm(): void {
    const point = this.selection();
    const address = point?.address || this.pinLabel.value.trim();
    if (point && address && !this.resolving()) {
      this.dialog.close({ ...point, address });
    }
  }

  private selectPoint(latitude: number, longitude: number): void {
    const point = this.map?.wrapLatLng([latitude, longitude]);
    if (!point || Math.abs(point.lat) > 90) return;
    const pinned = { address: '', latitude: Number(point.lat.toFixed(6)), longitude: Number(point.lng.toFixed(6)) };
    this.select(pinned, false);
    this.resolving.set(true);
    this.lookup = timer(250).pipe(
      switchMap(() => this.api.get<ChosenLocation | null>('/api/shipments/places/reverse', {
        params: { lat: pinned.latitude, lng: pinned.longitude },
      })),
      retry({ count: 1, delay: (error: unknown) => error instanceof HttpErrorResponse && error.status === 429
        ? timer(1200)
        : throwError(() => error) }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (place) => {
        if (place) this.selection.set({ ...pinned, address: place.address, city: place.city });
        this.resolving.set(false);
      },
      error: () => this.resolving.set(false),
    });
  }
}
