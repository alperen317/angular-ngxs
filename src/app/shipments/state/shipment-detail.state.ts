import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Action, Selector, State, type StateContext } from '@ngxs/store';
import { type Observable, tap } from 'rxjs';

import { ShipmentsService } from '../data-access/shipments.service';
import type { ShipmentDetail } from '../shipment.model';
import { LoadShipmentDetail, UpdateShipmentStatus } from './shipment-detail.actions';

type SaveStatus = 'idle' | 'saving' | 'success' | 'conflict' | 'error';

interface ShipmentDetailModel {
  readonly id: string | null;
  readonly shipment: ShipmentDetail | null;
  readonly loadStatus: 'idle' | 'loading' | 'success' | 'not-found' | 'error';
  readonly savesById: Readonly<Partial<Record<string, SaveStatus>>>;
}

@State<ShipmentDetailModel>({
  name: 'shipmentDetail',
  defaults: { id: null, shipment: null, loadStatus: 'idle', savesById: {} },
})
@Injectable()
export class ShipmentDetailState {
  private readonly service = inject(ShipmentsService);

  @Selector()
  static view(state: ShipmentDetailModel): ShipmentDetailModel {
    return state;
  }

  @Selector()
  static saveStatus({ id, savesById }: ShipmentDetailModel): SaveStatus {
    return id === null ? 'idle' : (savesById[id] ?? 'idle');
  }

  @Action(LoadShipmentDetail, { cancelUncompleted: true })
  load(
    ctx: StateContext<ShipmentDetailModel>,
    { id }: LoadShipmentDetail,
  ): Observable<ShipmentDetail> {
    const { savesById } = ctx.getState();
    const { [id]: saveStatus, ...otherSaves } = savesById;
    ctx.patchState({
      id,
      shipment: null,
      loadStatus: 'loading',
      savesById: saveStatus === 'saving' ? savesById : otherSaves,
    });

    return this.service.getById(id).pipe(
      tap({
        next: (shipment) => {
          if (ctx.getState().loadStatus === 'loading') {
            ctx.patchState({ shipment, loadStatus: 'success' });
          }
        },
        error: (error: unknown) => {
          if (ctx.getState().loadStatus === 'loading') {
            const loadStatus =
              error instanceof HttpErrorResponse && error.status === 404 ? 'not-found' : 'error';
            ctx.patchState({ loadStatus });
          }
        },
      }),
    );
  }

  @Action(UpdateShipmentStatus)
  save(
    ctx: StateContext<ShipmentDetailModel>,
    { id, status }: UpdateShipmentStatus,
  ): Observable<ShipmentDetail> | void {
    if (ctx.getState().savesById[id] === 'saving') {
      return;
    }

    this.patchSave(ctx, id, 'saving');
    return this.service.updateStatus(id, status).pipe(
      tap({
        next: (shipment) => this.patchSave(ctx, id, 'success', shipment),
        error: (error: unknown) => {
          const saveStatus =
            error instanceof HttpErrorResponse && error.status === 409 ? 'conflict' : 'error';
          this.patchSave(ctx, id, saveStatus);
        },
      }),
    );
  }

  private patchSave(
    ctx: StateContext<ShipmentDetailModel>,
    id: string,
    status: SaveStatus,
    shipment?: ShipmentDetail,
  ): void {
    const state = ctx.getState();
    const savesById = { ...state.savesById, [id]: status };
    if (shipment && state.id === id) {
      ctx.patchState({ savesById, shipment, loadStatus: 'success' });
    } else {
      ctx.patchState({ savesById });
    }
  }
}
