import { DatePipe, JsonPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { ShipmentActivity } from './shipment-activity';

@Component({
  selector: 'app-shipment-activity-panel',
  imports: [DatePipe, JsonPipe],
  templateUrl: './shipment-activity-panel.html',
  styleUrl: './shipment-activity-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShipmentActivityPanel {
  protected readonly entries = inject(ShipmentActivity).entries;
  protected readonly selectedId = signal<number | null>(null);
  protected readonly selected = computed(() =>
    this.entries().find(({ id }) => id === this.selectedId()) ?? this.entries()[0],
  );
  protected readonly changes = computed(() => {
    const entry = this.selected();
    if (!entry?.after) {
      return [];
    }
    const after = entry.after;
    return Object.entries(entry.before)
      .filter(([field, before]) => before !== after[field])
      .map(([field, before]) => ({ field, before, after: after[field] }));
  });
}
