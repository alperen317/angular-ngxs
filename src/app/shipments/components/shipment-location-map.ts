import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input,
  signal, viewChild, type AfterViewInit,
} from '@angular/core';
import type { LayerGroup, Map } from 'leaflet';

import type { ShipmentDetail, Warehouse } from '../shipment.model';

@Component({
  selector: 'app-shipment-location-map',
  template: `
    <div #surface class="map" role="region" aria-label="Shipment map" [hidden]="unavailable()"></div>
    @if (unavailable()) { <p role="status">The map could not be loaded.</p> }
    <dl class="locations">
      @for (point of points(); track point.kind) {
        <div>
          <dt [style.--pin-color]="point.color">{{ point.kind }}</dt>
          <dd>{{ point.label }}</dd>
        </div>
      }
    </dl>
    @if (!unavailable() && routeCoordinates()) {
      <p class="route-summary" role="status">
        @if (routeStatus() === 'loading') { Calculating driving route… }
        @if (routeStatus() === 'ready') {
          <span class="route-key" aria-hidden="true"></span> Estimated driving route
        }
        @if (routeStatus() === 'unavailable') { Driving route is unavailable. }
      </p>
    }
  `,
  styles: `
    .map {
      height: clamp(18rem, 46vh, 32rem);
      border: 1px solid var(--shipment-border);
      border-radius: 0.75rem;
      isolation: isolate;
    }
    .locations { display: flex; flex-wrap: wrap; gap: 0.75rem 1.5rem; margin: 0.75rem 0 0; }
    dt { font-weight: 600; }
    dt::before {
      content: ''; display: inline-block; width: 0.65rem; height: 0.65rem;
      border-radius: 50%; background: var(--pin-color); margin-inline-end: 0.4rem;
    }
    dd { margin: 0.2rem 0 0; overflow-wrap: anywhere; }
    .route-summary { margin: 0.75rem 0 0; }
    .route-key {
      display: inline-block;
      width: 1rem;
      height: 0.2rem;
      margin-inline-end: 0.25rem;
      border-radius: 1rem;
      background: var(--route-color);
      vertical-align: middle;
    }
    :host { --route-color: #3426a8; }
    @media (max-width: 35rem) {
      .map { height: clamp(15rem, 42vh, 22rem); }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShipmentLocationMap implements AfterViewInit {
  readonly shipment = input.required<ShipmentDetail>();
  readonly warehouse = input<Warehouse | null>(null);
  private readonly surface = viewChild.required<ElementRef<HTMLDivElement>>('surface');
  private readonly destroyRef = inject(DestroyRef);
  private readonly context = signal<{
    map: Map;
    pins: LayerGroup;
    leaflet: typeof import('leaflet');
  } | null>(null);
  protected readonly unavailable = signal(false);
  protected readonly routeStatus = signal<'loading' | 'ready' | 'unavailable'>('loading');

  protected readonly points = computed(() => {
    const shipment = this.shipment();
    const warehouse = this.warehouse();
    return [
      {
        kind: 'Warehouse', color: '#1457a6', radius: 11,
        latitude: warehouse?.latitude, longitude: warehouse?.longitude,
        label: [warehouse?.label, warehouse?.location].filter(Boolean).join(' · '),
      },
      {
        kind: 'Destination', color: '#a6411e', radius: 7,
        latitude: shipment.destinationLatitude, longitude: shipment.destinationLongitude,
        label: shipment.destinationAddress || shipment.destinationCity,
      },
    ].flatMap(({ latitude, longitude, ...point }) =>
      typeof latitude === 'number' && typeof longitude === 'number'
        && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
        ? [{ ...point, coordinates: [latitude, longitude] as [number, number] }]
        : [],
    );
  });

  protected readonly routeCoordinates = computed(() => {
    const points = this.points();
    return points.length === 2
      ? points.map(({ coordinates: [lat, lng] }) => `${lng},${lat}`).join(';')
      : null;
  });

  constructor() {
    effect(() => {
      const context = this.context();
      const points = this.points();
      if (!context || points.length === 0) return;

      const { map, pins, leaflet } = context;
      pins.clearLayers();
      for (const point of points) {
        const tooltip = this.surface().nativeElement.ownerDocument.createElement('span');
        tooltip.textContent = `${point.kind}: ${point.label}`;
        leaflet.circleMarker(point.coordinates, {
          className: `shipment-pin-${point.kind.toLowerCase()}`,
          radius: point.radius,
          color: '#fff',
          weight: 2,
          fillColor: point.color,
          fillOpacity: 1,
        }).bindTooltip(tooltip).addTo(pins);
      }
      if (points.length === 1) {
        map.setView(points[0].coordinates, 14);
      } else {
        map.fitBounds(points.map((point) => point.coordinates), { padding: [32, 32], maxZoom: 15 });
      }
    });

    effect((onCleanup) => {
      const context = this.context();
      const coordinates = this.routeCoordinates();
      if (!context || !coordinates) return;

      const request = new AbortController();
      const { map, leaflet } = context;
      const routeLayer = leaflet.layerGroup().addTo(map);
      this.routeStatus.set('loading');
      const timer = setTimeout(async () => {
        try {
          const url = new URL(`https://routing.openstreetmap.de/routed-car/route/v1/driving/${coordinates}`);
          url.search = 'overview=simplified&geometries=geojson&generate_hints=false';
          const response = await fetch(url, {
            signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
          });
          if (!response.ok) throw new Error('Routing request failed');
          const result: {
            code: string;
            routes?: { geometry?: { coordinates?: [number, number][] } }[];
          } = await response.json();
          const path = result.routes?.[0]?.geometry?.coordinates;
          if (result.code !== 'Ok' || !path || path.length < 2) throw new Error('No route');
          if (request.signal.aborted) return;

          const line = leaflet.polyline(path.map(([lng, lat]) => [lat, lng]), {
            className: 'shipment-driving-route', color: 'var(--route-color)', weight: 5, interactive: false,
          }).addTo(routeLayer);
          line.bringToBack();
          const bounds = line.getBounds();
          for (const point of this.points()) bounds.extend(point.coordinates);
          map.fitBounds(bounds, { padding: [32, 32], maxZoom: 15, animate: false });
          this.routeStatus.set('ready');
        } catch {
          if (!request.signal.aborted) this.routeStatus.set('unavailable');
        }
      }, 1000);

      onCleanup(() => {
        clearTimeout(timer);
        request.abort();
        routeLayer.remove();
      });
    });
  }

  async ngAfterViewInit(): Promise<void> {
    try {
      const leaflet = await import('leaflet/dist/leaflet-src.esm.js');
      if (this.destroyRef.destroyed) return;

      const map = leaflet.map(this.surface().nativeElement, { scrollWheelZoom: false });
      this.destroyRef.onDestroy(() => map.remove());
      leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
      }).addTo(map);
      map.attributionControl.addAttribution(
        '<a href="https://routing.openstreetmap.de/about.html">OSRM / FOSSGIS</a> · <a href="https://www.openstreetmap.org/fixthemap">Fix the map</a>',
      );
      this.context.set({ map, pins: leaflet.layerGroup().addTo(map), leaflet });
    } catch {
      if (!this.destroyRef.destroyed) this.unavailable.set(true);
    }
  }
}
