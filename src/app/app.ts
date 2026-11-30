import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { Store } from '@ngxs/store';
import { distinctUntilChanged, filter, map } from 'rxjs';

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
  imports: [MatButtonModule, RouterOutlet],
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
  protected readonly sampleAdded = computed(() =>
    this.shipments().some(({ id }) => id === sampleShipment.id),
  );

  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        map(() => this.route.snapshot.queryParamMap.get('status')),
        map((value) => filterStatuses.find((option) => option === value) ?? null),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((status) => {
        if (status !== this.selectedStatus()) {
          this.store.dispatch(new SetStatusFilter(status));
        }

        this.loadShipments(status);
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

  protected loadShipments(status = this.selectedStatus()): void {
    this.store.dispatch(new LoadShipments(status)).subscribe({
      // The action records the error for the template before notifying callers.
      error: () => {},
    });
  }
}
