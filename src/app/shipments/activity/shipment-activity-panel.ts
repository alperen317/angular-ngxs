import { DatePipe, JsonPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';

import { ShipmentActivity } from './shipment-activity';
import { ShipmentScenarios } from './shipment-scenarios';

@Component({
  selector: 'app-shipment-activity-panel',
  imports: [DatePipe, JsonPipe, MatButtonModule],
  templateUrl: './shipment-activity-panel.html',
  styleUrl: './shipment-activity-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShipmentActivityPanel {
  protected readonly entries = inject(ShipmentActivity).entries;
  protected readonly scenarios = inject(ShipmentScenarios);
  protected readonly selectedId = signal<number | null>(null);
  protected readonly selected = computed(() =>
    this.entries().find(({ id }) => id === this.selectedId()) ?? this.entries()[0],
  );
  protected readonly conflictFlow = computed(() => {
    const action = this.selected();
    if (!action) {
      return null;
    }
    const entries = this.entries();
    const reload = action.causedBy === null
      ? entries.find((entry) => entry.causedBy === action.id)
      : action;
    const save = reload && entries.find((entry) => entry.id === reload.causedBy);
    return save && reload ? { save, reload } : null;
  });
  protected readonly changes = computed(() => {
    const entry = this.selected();
    if (!entry || (!entry.during && !entry.after)) {
      return [];
    }
    return Object.entries(entry.before)
      .map(([field, before]) => ({
        field,
        before,
        during: entry.during?.[field],
        after: entry.after?.[field],
      }))
      .filter(({ before, during, after }) =>
        (during !== undefined && before !== during) || (after !== undefined && before !== after),
      );
  });
}
