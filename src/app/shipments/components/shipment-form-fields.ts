import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import type { CreateShipmentInput } from '../shipment.model';
import { ShipmentsService } from '../data-access/shipments.service';
import { LocationPickerButton, type ChosenLocation } from './location-picker';
import { deliveryLocalMinute, isoDayFromCalendarDate, shipmentCalendarProviders } from '../shipment-date';

export function createShipmentForm() {
  return new FormGroup({
    originWarehouseId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    destinationCity: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(80)],
    }),
    destinationPoint: new FormControl<ChosenLocation | null>(null),
    deliveryDate: new FormControl<Date | null>(null, Validators.required),
    deliveryTime: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^(?:[01]\d|2[0-3]):[0-5]\d$/)],
    }),
  });
}

export function readShipmentDraft(
  form: ReturnType<typeof createShipmentForm>,
  previousDelivery?: string,
): CreateShipmentInput | null {
  const { originWarehouseId, destinationCity, destinationPoint, deliveryDate, deliveryTime } = form.getRawValue();
  const localMinute = `${isoDayFromCalendarDate(deliveryDate)}T${deliveryTime}`;
  let delivery = previousDelivery;
  if (!delivery || localMinute !== deliveryLocalMinute(delivery)) {
    const next = new Date(`${localMinute}:00+03:00`);
    if (!(next.getTime() > Date.now())) {
      return null;
    }
    delivery = next.toISOString();
  }
  return {
    originWarehouseId, destinationCity: destinationCity.trim(), estimatedDeliveryAt: delivery,
    ...(destinationPoint && {
      destinationAddress: destinationPoint.address || null,
      destinationLatitude: destinationPoint.latitude,
      destinationLongitude: destinationPoint.longitude,
    }),
  };
}

@Component({
  selector: 'app-shipment-form-fields',
  imports: [ReactiveFormsModule, MatDatepickerModule, MatFormFieldModule, MatInputModule, MatSelectModule, LocationPickerButton],
  providers: shipmentCalendarProviders,
  templateUrl: './shipment-form-fields.html',
  styleUrl: './shipment-form-fields.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShipmentFormFields {
  readonly group = input.required<ReturnType<typeof createShipmentForm>>();
  protected readonly warehouses = inject(ShipmentsService).warehouses;

  protected chooseDestination(point: ChosenLocation | null): void {
    const controls = this.group().controls;
    if (point?.city) controls.destinationCity.setValue(point.city.slice(0, 80));
    controls.destinationPoint.setValue(point ? { ...point, address: point.address.slice(0, 200) } : null);
    controls.destinationPoint.markAsDirty();
  }
}
