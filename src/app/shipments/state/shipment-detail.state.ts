import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Action, Selector, State, type StateContext } from '@ngxs/store';
import { type Observable, tap } from 'rxjs';

import { ShipmentsService } from '../data-access/shipments.service';
import type { Shipment } from '../shipment.model';
import { LoadShipmentDetail } from './shipment-detail.actions';

interface ShipmentDetailModel {
  readonly id: string | null;
  readonly shipment: Shipment | null;
  readonly loadStatus: 'idle' | 'loading' | 'success' | 'not-found' | 'error';
}

@State<ShipmentDetailModel>({
  name: 'shipmentDetail',
  defaults: { id: null, shipment: null, loadStatus: 'idle' },
})
@Injectable()
export class ShipmentDetailState {
  private readonly service = inject(ShipmentsService);

  @Selector()
  static view(state: ShipmentDetailModel): ShipmentDetailModel {
    return state;
  }

  @Action(LoadShipmentDetail, { cancelUncompleted: true })
  load(
    ctx: StateContext<ShipmentDetailModel>,
    { id }: LoadShipmentDetail,
  ): Observable<Shipment> {
    ctx.setState({ id, shipment: null, loadStatus: 'loading' });
    return this.service.getById(id).pipe(
      tap({
        next: (shipment) => ctx.patchState({ shipment, loadStatus: 'success' }),
        error: (error: unknown) => {
          const loadStatus = error instanceof HttpErrorResponse && error.status === 404
            ? 'not-found'
            : 'error';
          ctx.patchState({ loadStatus });
        },
      }),
    );
  }
}
