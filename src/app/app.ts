import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterOutlet } from '@angular/router';
import { Store } from '@ngxs/store';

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

  protected readonly shipments = this.store.selectSignal(ShipmentsState.items);
  protected readonly visibleShipments = this.store.selectSignal(ShipmentsState.visibleItems);
  protected readonly selectedStatus = this.store.selectSignal(ShipmentsState.selectedStatus);
  protected readonly loadStatus = this.store.selectSignal(ShipmentsState.loadStatus);
  protected readonly statusLabels = statusLabels;
  protected readonly filterStatuses = filterStatuses;
  protected readonly sampleAdded = computed(() =>
    this.shipments().some(({ id }) => id === sampleShipment.id),
  );

  protected addSampleShipment(): void {
    this.store.dispatch(new AddShipment(sampleShipment));
  }

  protected setStatusFilter(status: ShipmentStatus | null): void {
    this.store.dispatch(new SetStatusFilter(status));
  }

  protected loadShipments(): void {
    this.store.dispatch(new LoadShipments()).subscribe({
      // The action records the error for the template before notifying callers.
      error: () => {},
    });
  }
}
