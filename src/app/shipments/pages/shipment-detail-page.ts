import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Store } from '@ngxs/store';
import { distinctUntilChanged, filter, map } from 'rxjs';

import { shipmentStatusLabels } from '../shipment.model';
import { LoadShipmentDetail } from '../state/shipment-detail.actions';
import { ShipmentDetailState } from '../state/shipment-detail.state';

@Component({
  selector: 'app-shipment-detail-page',
  imports: [DatePipe, MatButton, RouterLink],
  templateUrl: './shipment-detail-page.html',
  styleUrl: './shipment-detail-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShipmentDetailPage {
  private readonly route = inject(ActivatedRoute);
  private readonly store = inject(Store);

  protected readonly view = this.store.selectSignal(ShipmentDetailState.view);
  protected readonly statusLabels = shipmentStatusLabels;

  constructor() {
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
}
