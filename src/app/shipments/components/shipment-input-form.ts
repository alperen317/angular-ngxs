import { formatDate } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, input, output } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import type { CreateShipmentInput } from '../shipment.model';

const deliveryTimeZone = '+0300';

function toLocalDeliveryTime(value: string): string {
  return formatDate(value, "yyyy-MM-dd'T'HH:mm", 'en-US', deliveryTimeZone);
}

@Component({
  selector: 'app-shipment-input-form',
  imports: [
    MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, ReactiveFormsModule,
  ],
  templateUrl: './shipment-input-form.html',
  styleUrl: './shipment-input-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShipmentInputForm {
  readonly initial = input<CreateShipmentInput | null>(null);
  readonly saving = input(false);
  readonly submitDisabled = input(false);
  readonly errorMessage = input<string | null>(null);
  readonly submitLabel = input.required<string>();
  readonly submitted = output<CreateShipmentInput>();
  readonly cancelled = output<void>();

  protected readonly form = new FormGroup({
    originWarehouseId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    destinationCity: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(80)],
    }),
    estimatedDeliveryAt: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });

  constructor() {
    effect(() => {
      const initial = this.initial();
      this.form.reset(initial ? {
        ...initial,
        estimatedDeliveryAt: toLocalDeliveryTime(initial.estimatedDeliveryAt),
      } : undefined);
    });
    effect(() => {
      if (this.saving()) {
        this.form.disable();
      } else {
        this.form.enable();
      }
    });
  }

  protected submit(): void {
    if (this.saving() || this.submitDisabled()) {
      return;
    }
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      return;
    }

    const { originWarehouseId, destinationCity, estimatedDeliveryAt } = this.form.getRawValue();
    const initial = this.initial();
    let delivery = initial?.estimatedDeliveryAt;
    if (!delivery || estimatedDeliveryAt !== toLocalDeliveryTime(delivery)) {
      const nextDelivery = new Date(`${estimatedDeliveryAt}+03:00`);
      if (!(nextDelivery.getTime() > Date.now())) {
        this.form.controls.estimatedDeliveryAt.setErrors({ future: true });
        return;
      }
      delivery = nextDelivery.toISOString();
    }

    this.submitted.emit({
      originWarehouseId,
      destinationCity: destinationCity.trim(),
      estimatedDeliveryAt: delivery,
    });
  }
}
