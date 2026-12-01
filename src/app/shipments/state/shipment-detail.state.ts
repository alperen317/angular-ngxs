import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Action, Selector, State, type StateContext } from '@ngxs/store';
import { catchError, concatWith, EMPTY, type Observable, tap, throwError } from 'rxjs';

import { ShipmentsService } from '../data-access/shipments.service';
import type { ShipmentDetail, ShipmentStatus } from '../shipment.model';
import {
  LoadShipmentDetail,
  ResetShipmentDetailsEdit,
  SetShipmentArchived,
  UpdateShipmentDetails,
  UpdateShipmentStatus,
} from './shipment-detail.actions';

type SaveStatus = 'idle' | 'saving' | 'refreshing' | 'success' | 'conflict' | 'refresh-error' | 'error';
type SaveMap = Readonly<Partial<Record<string, SaveStatus>>>;
type SaveMapKey = 'savesById' | 'detailSavesById' | 'archiveSavesById';
type PendingStatusMap = Readonly<Partial<Record<string, ShipmentStatus>>>;

interface ShipmentDetailModel {
  readonly id: string | null;
  readonly shipment: ShipmentDetail | null;
  readonly loadStatus: 'idle' | 'loading' | 'success' | 'not-found' | 'error';
  readonly savesById: SaveMap;
  readonly detailSavesById: SaveMap;
  readonly archiveSavesById: SaveMap;
  readonly pendingStatusesById: PendingStatusMap;
}

@State<ShipmentDetailModel>({
  name: 'shipmentDetail',
  defaults: {
    id: null, shipment: null, loadStatus: 'idle', savesById: {}, detailSavesById: {},
    pendingStatusesById: {}, archiveSavesById: {},
  },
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
  static displayedStatus({ shipment, pendingStatusesById }: ShipmentDetailModel): ShipmentStatus | null {
    return shipment ? (pendingStatusesById[shipment.id] ?? shipment.status) : null;
  }

  @Selector()
  static detailSaveStatus({ id, detailSavesById }: ShipmentDetailModel): SaveStatus {
    return id === null ? 'idle' : (detailSavesById[id] ?? 'idle');
  }

  @Selector()
  static archiveSaveStatus({ id, archiveSavesById }: ShipmentDetailModel): SaveStatus {
    return id === null ? 'idle' : (archiveSavesById[id] ?? 'idle');
  }

  @Action(LoadShipmentDetail, { cancelUncompleted: true })
  load(
    ctx: StateContext<ShipmentDetailModel>,
    { id }: LoadShipmentDetail,
  ): Observable<ShipmentDetail> {
    const { savesById, detailSavesById, archiveSavesById } = ctx.getState();
    const { [id]: saveStatus, ...otherSaves } = savesById;
    const { [id]: detailsStatus, ...otherDetailSaves } = detailSavesById;
    const { [id]: archiveStatus, ...otherArchiveSaves } = archiveSavesById;
    ctx.patchState({
      id,
      shipment: null,
      loadStatus: 'loading',
      savesById: saveStatus === 'saving' || saveStatus === 'refreshing' ? savesById : otherSaves,
      detailSavesById: detailsStatus === 'saving' ? detailSavesById : otherDetailSaves,
      archiveSavesById: archiveStatus === 'saving' ? archiveSavesById : otherArchiveSaves,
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

  @Action(SetShipmentArchived)
  saveArchive(
    ctx: StateContext<ShipmentDetailModel>,
    { id, archived }: SetShipmentArchived,
  ): Observable<ShipmentDetail> | void {
    if (this.isSaving(ctx.getState(), id)) {
      return;
    }

    this.patchSave(ctx, 'archiveSavesById', id, 'saving');
    return this.service.setArchived(id, archived).pipe(
      tap({
        next: (shipment) => this.patchSave(ctx, 'archiveSavesById', id, 'success', shipment),
        error: () => this.patchSave(ctx, 'archiveSavesById', id, 'error'),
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
    const state = ctx.getState();
    if (this.isSaving(state, id) || state.savesById[id] === 'refresh-error') {
      return;
    }

    this.patchSave(ctx, 'savesById', id, 'saving', undefined, {
      ...state.pendingStatusesById,
      [id]: status,
    });
    return this.service.updateStatus(id, status).pipe(
      tap((shipment) => this.finishStatusSave(ctx, id, 'success', shipment)),
      catchError((error: unknown) => {
        const current = ctx.getState();
        if (!(error instanceof HttpErrorResponse) || error.status !== 409) {
          this.finishStatusSave(ctx, id, 'error');
          return throwError(() => error);
        }
        if (current.id !== id) {
          this.finishStatusSave(ctx, id, 'conflict');
          return throwError(() => error);
        }

        this.finishStatusSave(ctx, id, 'refreshing');
        return this.service.getById(id).pipe(
          tap((shipment) => {
            const latest = ctx.getState();
            const refresh = latest.shipment === current.shipment ? shipment : undefined;
            this.patchSave(ctx, 'savesById', id, 'conflict', refresh);
          }),
          catchError(() => {
            this.patchSave(ctx, 'savesById', id, 'refresh-error');
            return EMPTY;
          }),
          concatWith(throwError(() => error)),
        );
      }),
    );
  }

  private isSaving(state: ShipmentDetailModel, id: string): boolean {
    return state.savesById[id] === 'saving' || state.savesById[id] === 'refreshing' ||
      state.detailSavesById[id] === 'saving' || state.archiveSavesById[id] === 'saving';
  }

  private finishStatusSave(
    ctx: StateContext<ShipmentDetailModel>,
    id: string,
    status: SaveStatus,
    shipment?: ShipmentDetail,
  ): void {
    const { [id]: pending, ...remaining } = ctx.getState().pendingStatusesById;
    this.patchSave(ctx, 'savesById', id, status, shipment, remaining);
  }

  private patchSave(
    ctx: StateContext<ShipmentDetailModel>,
    key: SaveMapKey,
    id: string,
    status: SaveStatus,
    shipment?: ShipmentDetail,
    pendingStatusesById = ctx.getState().pendingStatusesById,
  ): void {
    const state = ctx.getState();
    const saves = { [key]: { ...state[key], [id]: status }, pendingStatusesById };
    if (shipment && state.id === id) {
      ctx.patchState({ ...saves, shipment, loadStatus: 'success' });
    } else {
      ctx.patchState(saves);
    }
  }
}
