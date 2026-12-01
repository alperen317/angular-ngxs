import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { Store } from '@ngxs/store';

import { shipmentStatusLabels, type ShipmentStatus } from '../shipment.model';
import { ShipmentsState } from '../state/shipments.state';

@Component({
  selector: 'app-shipment-operations',
  templateUrl: './shipment-operations.html',
  styleUrl: './shipment-operations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShipmentOperations {
  private readonly store = inject(Store);
  protected readonly operations = this.store.selectSignal(ShipmentsState.operations);
  protected readonly status = this.store.selectSignal(ShipmentsState.loadStatus);
  protected readonly selected = this.store.selectSignal(ShipmentsState.selectedStatus);
  protected readonly labels = shipmentStatusLabels;
  readonly statusSelected = output<ShipmentStatus | null>();
}
