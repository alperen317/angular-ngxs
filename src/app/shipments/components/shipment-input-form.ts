import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import type { CreateShipmentInput } from '../shipment.model';
import {
  calendarDateFromIsoDay,
  deliveryLocalMinute,
  isoDayFromCalendarDate,
  shipmentCalendarProviders,
} from '../shipment-date';

@Component({
  selector: 'app-shipment-input-form',
  imports: [
    MatButtonModule, MatDatepickerModule, MatFormFieldModule, MatInputModule, MatSelectModule,
    ReactiveFormsModule,
  ],
  providers: shipmentCalendarProviders,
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

  protected readonly invalidDelivery = signal(false);
  protected readonly form = new FormGroup({
    originWarehouseId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    destinationCity: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(80)],
    }),
    deliveryDate: new FormControl<Date | null>(null, Validators.required),
    deliveryTime: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^(?:[01]\d|2[0-3]):[0-5]\d$/)],
    }),
  });

  constructor() {
    effect(() => {
      const initial = this.initial();
      const [date, time] = initial ? deliveryLocalMinute(initial.estimatedDeliveryAt).split('T') : [];
      this.form.reset({
        originWarehouseId: initial?.originWarehouseId ?? '',
        destinationCity: initial?.destinationCity ?? '',
        deliveryDate: calendarDateFromIsoDay(date),
        deliveryTime: time ?? '',
      });
      this.invalidDelivery.set(false);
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
    this.invalidDelivery.set(false);
    if (this.form.invalid) {
      return;
    }

    const { originWarehouseId, destinationCity, deliveryDate, deliveryTime } = this.form.getRawValue();
    const localMinute = `${isoDayFromCalendarDate(deliveryDate)}T${deliveryTime}`;
    const initial = this.initial();
    let delivery = initial?.estimatedDeliveryAt;
    if (!delivery || localMinute !== deliveryLocalMinute(delivery)) {
      const nextDelivery = new Date(`${localMinute}:00+03:00`);
      if (!(nextDelivery.getTime() > Date.now())) {
        this.invalidDelivery.set(true);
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
