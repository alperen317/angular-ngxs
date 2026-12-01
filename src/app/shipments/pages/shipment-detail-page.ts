import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatOption, MatSelect } from '@angular/material/select';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Store } from '@ngxs/store';
import { distinctUntilChanged, filter, map } from 'rxjs';

import { shipmentStatusLabels, type ShipmentStatus } from '../shipment.model';
import { LoadShipmentDetail, UpdateShipmentStatus } from '../state/shipment-detail.actions';
import { ShipmentDetailState } from '../state/shipment-detail.state';

const nextStatuses: Readonly<Record<ShipmentStatus, readonly ShipmentStatus[]>> = {
  PREPARING: ['IN_TRANSIT'],
  IN_TRANSIT: ['DELAYED', 'DELIVERED'],
  DELAYED: ['IN_TRANSIT', 'DELIVERED'],
  DELIVERED: [],
};

@Component({
  selector: 'app-shipment-detail-page',
  imports: [DatePipe, MatButton, MatFormField, MatLabel, MatOption, MatSelect, ReactiveFormsModule, RouterLink],
  templateUrl: './shipment-detail-page.html',
  styleUrl: './shipment-detail-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShipmentDetailPage {
  private readonly route = inject(ActivatedRoute);
  private readonly store = inject(Store);

  protected readonly view = this.store.selectSignal(ShipmentDetailState.view);
  protected readonly saveStatus = this.store.selectSignal(ShipmentDetailState.saveStatus);
  protected readonly statusLabels = shipmentStatusLabels;
  protected readonly statusControl = new FormControl<ShipmentStatus | null>(null);
  protected readonly statusForm = new FormGroup({ status: this.statusControl });
  private readonly shipment = computed(() => this.view().shipment);
  protected readonly nextStatuses = computed(() => {
    const shipment = this.shipment();
    return shipment === null ? [] : nextStatuses[shipment.status];
  });

  constructor() {
    effect(() => {
      this.shipment();
      this.statusControl.reset(null, { emitEvent: false });
    });

    this.route.paramMap.pipe(
      map((params) => params.get('id')),
      filter((id): id is string => id !== null),
      distinctUntilChanged(),
      takeUntilDestroyed(),
    ).subscribe((id) => this.load(id));
  }

  protected load(id: string): void {
    this.store.dispatch(new LoadShipmentDetail(id)).subscribe({
      // The state translates HTTP failures into view states.
      error: () => {},
    });
  }

  protected save(id: string): void {
    const status = this.statusControl.value;
    const saveStatus = this.saveStatus();
    if (
      status === null ||
      saveStatus === 'saving' ||
      saveStatus === 'conflict' ||
      !this.nextStatuses().includes(status)
    ) {
      return;
    }

    this.store.dispatch(new UpdateShipmentStatus(id, status)).subscribe({
      // The form stays populated when the request fails.
      error: () => {},
    });
  }
}
