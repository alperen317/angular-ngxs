import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { Store } from '@ngxs/store';

import { ShipmentsState } from '../state/shipments.state';

@Component({
  selector: 'app-warehouse-overdue-chart',
  templateUrl: './warehouse-overdue-chart.html',
  styleUrl: './warehouse-overdue-chart.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WarehouseOverdueChart {
  private readonly store = inject(Store);
  protected readonly rows = this.store.selectSignal(ShipmentsState.warehouseOverdueRows);
  protected readonly status = this.store.selectSignal(ShipmentsState.loadStatus);
  private readonly filters = this.store.selectSignal(ShipmentsState.deliveryFilters);
  protected readonly selected = computed(() => this.filters().overdue ? this.filters().warehouseId : null);
  readonly warehouseSelected = output<string | null>();
}
