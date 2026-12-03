import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import { ShipmentsService } from '../data-access/shipments.service';
import type { Warehouse } from '../shipment.model';
import { LocationPickerButton, type ChosenLocation } from './location-picker';

@Component({
  selector: 'app-warehouse-create-form',
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, LocationPickerButton],
  template: `
    <form [formGroup]="form" (ngSubmit)="save()">
      <div class="fields">
        <mat-form-field appearance="outline">
          <mat-label>Warehouse name</mat-label>
          <input matInput formControlName="label" maxlength="80" [readonly]="!!editing()" required />
          <mat-error>Enter a warehouse name.</mat-error>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Location</mat-label>
          <input matInput formControlName="location" maxlength="200" required />
          <mat-hint>City, district, or street address</mat-hint>
          <mat-error>Enter a warehouse location.</mat-error>
        </mat-form-field>
      </div>
      <app-location-picker-button label="Choose warehouse on map" [initial]="point()" [disabled]="saving()"
        (chosen)="chooseLocation($event)" />
      @if (error(); as message) {
        <p role="alert">{{ message }}</p>
      }
      <button mat-flat-button type="submit" [disabled]="saving()">
        {{ saving() ? 'Saving…' : 'Save warehouse' }}
      </button>
      <button mat-button type="button" [disabled]="saving()" (click)="closed.emit()">Cancel</button>
    </form>
    <details>
      <summary>Existing warehouses</summary>
      <ul>
        @for (warehouse of warehouses(); track warehouse.id) {
          <li>
            {{ warehouse.label }} · {{ warehouse.location ?? 'Location unavailable' }}
            <button mat-button type="button" [disabled]="saving()"
              [attr.aria-label]="'Edit location for ' + warehouse.label"
              (click)="editRequested.emit(warehouse)">Edit location</button>
          </li>
        }
      </ul>
    </details>
  `,
  styles: `
    .fields {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
      gap: 0.75rem;
      margin-block-end: 1rem;
    }
    [role='alert'] { color: var(--mat-sys-error); }
    details { margin-block-start: 1rem; }
    summary { cursor: pointer; }
    li { overflow-wrap: anywhere; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WarehouseCreateForm {
  private readonly api = inject(ShipmentsService);
  private readonly destroyRef = inject(DestroyRef);
  readonly closed = output<void>();
  readonly created = output<Warehouse>();
  readonly editing = input<Warehouse | null>(null);
  readonly editRequested = output<Warehouse>();
  protected readonly warehouses = this.api.warehouses;
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly point = signal<ChosenLocation | null>(null);
  protected readonly form = new FormGroup({
    label: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(80)] }),
    location: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(200)] }),
  });

  constructor() {
    effect(() => {
      const warehouse = this.editing();
      this.form.reset({ label: warehouse?.label ?? '', location: warehouse?.location ?? '' });
      this.point.set(warehouse?.latitude != null && warehouse.longitude != null
        ? { address: /^-?\d+(?:\.\d+)?,\s*-?\d+(?:\.\d+)?$/.test(warehouse.location ?? '') ? '' : warehouse.location ?? '',
            latitude: warehouse.latitude, longitude: warehouse.longitude }
        : null);
      this.error.set(null);
    });
  }

  protected chooseLocation(point: ChosenLocation | null): void {
    this.point.set(point);
    if (point) {
      this.form.controls.location.setValue(point.address.slice(0, 200));
    }
  }

  protected save(): void {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    this.error.set(null);
    if (this.form.invalid) return;
    const { label, location } = this.form.getRawValue();
    this.saving.set(true);
    this.form.disable();
    const warehouse = this.editing();
    const point = this.point();
    const request = warehouse
      ? this.api.updateWarehouseLocation(warehouse.id, location.trim(), point?.latitude, point?.longitude)
      : this.api.createWarehouse(label.trim(), location.trim(), point?.latitude, point?.longitude);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (warehouse) => this.created.emit(warehouse),
      error: (error: unknown) => {
        this.form.enable();
        this.saving.set(false);
        this.error.set(error instanceof HttpErrorResponse && error.status === 409
          ? 'A warehouse with this name already exists.'
          : 'The warehouse could not be saved. Try again.');
      },
    });
  }
}
