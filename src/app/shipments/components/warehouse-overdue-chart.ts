import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { Store } from '@ngxs/store';

import { ShipmentsService } from '../data-access/shipments.service';
import { ShipmentsState } from '../state/shipments.state';

@Component({
  selector: 'app-warehouse-overdue-chart',
  templateUrl: './warehouse-overdue-chart.html',
  styleUrl: './warehouse-overdue-chart.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WarehouseOverdueChart {
  private readonly store = inject(Store);
  private readonly counts = this.store.selectSignal(ShipmentsState.warehouseOverdueCounts);
  private readonly warehouses = inject(ShipmentsService).warehouses;
  protected readonly rows = computed(() => {
    const counts = this.counts();
    if (!counts) return null;
    const rows = this.warehouses().map((row) => ({ ...row, count: counts[row.id] ?? 0 }));
    const maximum = Math.max(1, ...rows.map(({ count }) => count));
    return rows.map((row) => ({ ...row, width: (row.count / maximum) * 100 }));
  });
  protected readonly status = this.store.selectSignal(ShipmentsState.loadStatus);
  private readonly filters = this.store.selectSignal(ShipmentsState.deliveryFilters);
  protected readonly selected = computed(() => this.filters().overdue ? this.filters().warehouseId : null);
  readonly warehouseSelected = output<string | null>();
}
