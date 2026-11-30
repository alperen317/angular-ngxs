import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterOutlet } from '@angular/router';
import { Store } from '@ngxs/store';

import type { Shipment } from './shipments/shipment.model';
import { AddShipment } from './shipments/state/shipments.actions';
import { ShipmentsState } from './shipments/state/shipments.state';

const sampleShipment: Shipment = {
  id: 'shipment-1',
  trackingNumber: 'SHP-1001',
  originWarehouseId: 'warehouse-1',
  destinationCity: 'Ankara',
  estimatedDeliveryAt: '2026-12-01T09:00:00Z',
  status: 'IN_TRANSIT',
};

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
  protected readonly sampleAdded = computed(() =>
    this.shipments().some(({ id }) => id === sampleShipment.id),
  );

  protected addSampleShipment(): void {
    this.store.dispatch(new AddShipment(sampleShipment));
  }
}
