import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Action, Selector, State, type StateContext } from '@ngxs/store';
import { type Observable, tap } from 'rxjs';

import { ShipmentsService } from '../data-access/shipments.service';
import type { ShipmentDetail } from '../shipment.model';
import {
  LoadShipmentDetail,
  ResetShipmentDetailsEdit,
  UpdateShipmentDetails,
  UpdateShipmentStatus,
} from './shipment-detail.actions';

type SaveStatus = 'idle' | 'saving' | 'success' | 'conflict' | 'error';
type SaveMap = Readonly<Partial<Record<string, SaveStatus>>>;
type SaveMapKey = 'savesById' | 'detailSavesById';

interface ShipmentDetailModel {
  readonly id: string | null;
  readonly shipment: ShipmentDetail | null;
  readonly loadStatus: 'idle' | 'loading' | 'success' | 'not-found' | 'error';
  readonly savesById: SaveMap;
  readonly detailSavesById: SaveMap;
}

@State<ShipmentDetailModel>({
  name: 'shipmentDetail',
  defaults: { id: null, shipment: null, loadStatus: 'idle', savesById: {}, detailSavesById: {} },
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

  @Selector()
  static detailSaveStatus({ id, detailSavesById }: ShipmentDetailModel): SaveStatus {
    return id === null ? 'idle' : (detailSavesById[id] ?? 'idle');
  }

  @Action(LoadShipmentDetail, { cancelUncompleted: true })
  load(
    ctx: StateContext<ShipmentDetailModel>,
    { id }: LoadShipmentDetail,
  ): Observable<ShipmentDetail> {
    const { savesById, detailSavesById } = ctx.getState();
    const { [id]: saveStatus, ...otherSaves } = savesById;
    const { [id]: detailsStatus, ...otherDetailSaves } = detailSavesById;
    ctx.patchState({
      id,
      shipment: null,
      loadStatus: 'loading',
      savesById: saveStatus === 'saving' ? savesById : otherSaves,
      detailSavesById: detailsStatus === 'saving' ? detailSavesById : otherDetailSaves,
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

  @Action(ResetShipmentDetailsEdit)
  resetDetailsEdit(ctx: StateContext<ShipmentDetailModel>, { id }: ResetShipmentDetailsEdit): void {
    const { detailSavesById } = ctx.getState();
    const { [id]: status, ...others } = detailSavesById;
    if (status && status !== 'saving') {
      ctx.patchState({ detailSavesById: others });
    }
  }

  @Action(UpdateShipmentDetails)
  saveDetails(
    ctx: StateContext<ShipmentDetailModel>,
    { id, changes }: UpdateShipmentDetails,
  ): Observable<ShipmentDetail> | void {
    if (this.isSaving(ctx.getState(), id)) {
      return;
    }

    this.patchSave(ctx, 'detailSavesById', id, 'saving');
    return this.service.updateDetails(id, changes).pipe(
      tap({
        next: (shipment) => this.patchSave(ctx, 'detailSavesById', id, 'success', shipment),
        error: () => this.patchSave(ctx, 'detailSavesById', id, 'error'),
      }),
    );
  }

  @Action(UpdateShipmentStatus)
  save(
    ctx: StateContext<ShipmentDetailModel>,
    { id, status }: UpdateShipmentStatus,
  ): Observable<ShipmentDetail> | void {
    if (this.isSaving(ctx.getState(), id)) {
      return;
    }

    this.patchSave(ctx, 'savesById', id, 'saving');
    return this.service.updateStatus(id, status).pipe(
      tap({
        next: (shipment) => this.patchSave(ctx, 'savesById', id, 'success', shipment),
        error: (error: unknown) => {
          const saveStatus =
            error instanceof HttpErrorResponse && error.status === 409 ? 'conflict' : 'error';
          this.patchSave(ctx, 'savesById', id, saveStatus);
        },
      }),
    );
  }

  private isSaving(state: ShipmentDetailModel, id: string): boolean {
    return state.savesById[id] === 'saving' || state.detailSavesById[id] === 'saving';
  }

  private patchSave(
    ctx: StateContext<ShipmentDetailModel>,
    key: SaveMapKey,
    id: string,
    status: SaveStatus,
    shipment?: ShipmentDetail,
  ): void {
    const state = ctx.getState();
    const saves = { [key]: { ...state[key], [id]: status } };
    if (shipment && state.id === id) {
      ctx.patchState({ ...saves, shipment, loadStatus: 'success' });
    } else {
      ctx.patchState(saves);
    }
  }
}
