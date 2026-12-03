import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';

import { ShipmentDateTimePipe } from '../shipment-date';
import type { CreateShipmentInput } from '../shipment.model';
import { ShipmentsService } from '../data-access/shipments.service';
import { ShipmentFormFields, createShipmentForm, readShipmentDraft } from './shipment-form-fields';

@Component({
  selector: 'app-bulk-shipment-draft',
  imports: [ReactiveFormsModule, MatButtonModule, ShipmentFormFields, ShipmentDateTimePipe],
  templateUrl: './bulk-shipment-draft.html',
  styles: `
    fieldset { min-inline-size: 0; margin: 0 0 1rem; padding: 0.75rem; border: 1px solid var(--shipment-border); }
    legend { font: var(--mat-sys-title-small); }
    .draft-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
    .draft-error { color: var(--mat-sys-error); }
    li { overflow-wrap: anywhere; margin-block: 0.375rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BulkShipmentDraft {
  readonly saving = input(false);
  readonly saveError = input(false);
  readonly submitted = output<readonly CreateShipmentInput[]>();
  readonly closed = output<void>();
  protected readonly maxRows = 50;
  protected readonly rows = new FormArray([createShipmentForm()]);
  protected readonly form = new FormGroup({ rows: this.rows });
  protected readonly preview = signal<readonly CreateShipmentInput[] | null>(null);
  protected readonly invalidDeliveryRows = signal<readonly number[]>([]);
  protected readonly warehouseLabel = inject(ShipmentsService).warehouseLabel;

  constructor() {
    effect(() => {
      if (this.saving()) {
        this.form.disable({ emitEvent: false });
      } else {
        this.form.enable({ emitEvent: false });
      }
    });
    this.rows.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.preview.set(null);
      this.invalidDeliveryRows.set([]);
    });
  }

  protected addRow(): void {
    if (!this.saving() && this.rows.length < this.maxRows) {
      this.rows.push(createShipmentForm());
    }
  }

  protected removeRow(index: number): void {
    if (!this.saving() && this.rows.length > 1) {
      this.rows.removeAt(index);
    }
  }

  protected showPreview(): void {
    if (this.saving()) {
      return;
    }
    this.rows.markAllAsTouched();
    const invalid: number[] = [];
    const drafts: CreateShipmentInput[] = [];
    this.rows.controls.forEach((row, index) => {
      if (row.invalid) {
        return;
      }
      const draft = readShipmentDraft(row);
      if (draft) {
        drafts.push(draft);
      } else {
        invalid.push(index);
      }
    });
    this.invalidDeliveryRows.set(invalid);
    this.preview.set(drafts.length === this.rows.length ? drafts : null);
  }

  protected save(): void {
    if (this.preview() && !this.saving()) {
      this.showPreview();
      const drafts = this.preview();
      if (drafts) {
        this.submitted.emit(drafts);
      }
    }
  }
}
