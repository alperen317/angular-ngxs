import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';

import { calendarDateFromIsoDay, deliveryLocalMinute } from '../shipment-date';
import type { CreateShipmentInput } from '../shipment.model';
import { ShipmentFormFields, createShipmentForm, readShipmentDraft } from './shipment-form-fields';

@Component({
  selector: 'app-shipment-input-form',
  imports: [MatButtonModule, ReactiveFormsModule, ShipmentFormFields],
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
  protected readonly form = createShipmentForm();

  constructor() {
    effect(() => {
      const initial = this.initial();
      const [date, time] = initial ? deliveryLocalMinute(initial.estimatedDeliveryAt).split('T') : [];
      this.form.reset({
        originWarehouseId: initial?.originWarehouseId ?? '',
        destinationCity: initial?.destinationCity ?? '',
        destinationPoint: initial?.destinationLatitude != null && initial.destinationLongitude != null
          ? { address: initial.destinationAddress ?? '', latitude: initial.destinationLatitude,
              longitude: initial.destinationLongitude }
          : null,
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

    const draft = readShipmentDraft(this.form, this.initial()?.estimatedDeliveryAt);
    if (!draft) {
      this.invalidDelivery.set(true);
      return;
    }
    this.submitted.emit(draft);
  }
}
