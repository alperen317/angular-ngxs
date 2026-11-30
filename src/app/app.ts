import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { Store } from '@ngxs/store';
import { debounceTime, distinctUntilChanged, filter, map, shareReplay, switchMap } from 'rxjs';

import type { Shipment, ShipmentStatus } from './shipments/shipment.model';
import { AddShipment, LoadShipments, SetStatusFilter } from './shipments/state/shipments.actions';
import { ShipmentsState } from './shipments/state/shipments.state';

const sampleShipment: Shipment = {
  id: 'shipment-1',
  trackingNumber: 'SHP-1001',
  originWarehouseId: 'warehouse-1',
  destinationCity: 'Ankara',
  estimatedDeliveryAt: '2026-12-01T09:00:00Z',
  status: 'IN_TRANSIT',
};

const statusLabels: Record<ShipmentStatus, string> = {
  PREPARING: 'Preparing',
  IN_TRANSIT: 'In transit',
  DELAYED: 'Delayed',
  DELIVERED: 'Delivered',
};

const filterStatuses: readonly ShipmentStatus[] = [
  'PREPARING',
  'IN_TRANSIT',
  'DELAYED',
  'DELIVERED',
];

@Component({
  selector: 'app-root',
  imports: [MatButtonModule, MatFormFieldModule, MatInputModule, ReactiveFormsModule, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly store = inject(Store);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly shipments = this.store.selectSignal(ShipmentsState.items);
  protected readonly visibleShipments = this.store.selectSignal(ShipmentsState.visibleItems);
  protected readonly selectedStatus = this.store.selectSignal(ShipmentsState.selectedStatus);
  protected readonly loadStatus = this.store.selectSignal(ShipmentsState.loadStatus);
  protected readonly statusLabels = statusLabels;
  protected readonly filterStatuses = filterStatuses;
  protected readonly searchControl = new FormControl('', { nonNullable: true });
  protected readonly sampleAdded = computed(() =>
    this.shipments().some(({ id }) => id === sampleShipment.id),
  );

  constructor() {
    const routeQuery = this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => {
        const params = this.route.snapshot.queryParamMap;
        const status = params.get('status');
        return {
          status: filterStatuses.find((option) => option === status) ?? null,
          query: params.get('q')?.trim() ?? '',
        };
      }),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    routeQuery
      .pipe(
        distinctUntilChanged((previous, current) =>
          previous.status === current.status && previous.query === current.query,
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ status, query }) => {
        if (status !== this.selectedStatus()) {
          this.store.dispatch(new SetStatusFilter(status));
        }

        this.loadShipments(status, query);
      });

    routeQuery
      .pipe(
        map(({ query }) => query),
        distinctUntilChanged(),
        switchMap((query) => {
          this.searchControl.setValue(query, { emitEvent: false });
          return this.searchControl.valueChanges.pipe(
            map((value) => value.trim()),
            debounceTime(300),
            filter((value) => value !== query),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((query) => {
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { q: query || null },
          queryParamsHandling: 'merge',
          preserveFragment: true,
          replaceUrl: true,
        });
      });
  }

  protected addSampleShipment(): void {
    this.store.dispatch(new AddShipment(sampleShipment));
  }

  protected updateStatusQuery(status: ShipmentStatus | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { status },
      queryParamsHandling: 'merge',
      preserveFragment: true,
    });
  }

  protected loadShipments(
    status = this.selectedStatus(),
    query = this.route.snapshot.queryParamMap.get('q')?.trim() ?? '',
  ): void {
    this.store.dispatch(new LoadShipments(status, query)).subscribe({
      // The action records the error for the template before notifying callers.
      error: () => {},
    });
  }
}
