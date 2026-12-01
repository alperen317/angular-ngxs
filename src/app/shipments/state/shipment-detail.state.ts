import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Action, Selector, State, type StateContext } from '@ngxs/store';
import { catchError, concatWith, EMPTY, ignoreElements, type Observable, tap, throwError } from 'rxjs';

import { ShipmentsService } from '../data-access/shipments.service';
import type { ShipmentDetail, ShipmentStatus } from '../shipment.model';
import {
  LoadShipmentDetail,
  ReloadShipmentAfterConflict,
  ResetShipmentDetailsEdit,
  SetShipmentArchived,
  UpdateShipmentDetails,
  UpdateShipmentStatus,
} from './shipment-detail.actions';

type SaveStatus = 'idle' | 'saving' | 'refreshing' | 'success' | 'conflict' | 'refresh-error' | 'error';
type SaveMap = Readonly<Partial<Record<string, SaveStatus>>>;
type SaveMapKey = 'savesById' | 'detailSavesById' | 'archiveSavesById';
type PendingStatusMap = Readonly<Partial<Record<string, ShipmentStatus>>>;

const saveMapKeys = {
  status: 'savesById', details: 'detailSavesById', archive: 'archiveSavesById',
} as const;

function saving(status: SaveStatus | undefined): boolean {
  return status === 'saving' || status === 'refreshing';
}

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
      savesById: saving(saveStatus) ? savesById : otherSaves,
      detailSavesById: saving(detailsStatus) ? detailSavesById : otherDetailSaves,
      archiveSavesById: saving(archiveStatus) ? archiveSavesById : otherArchiveSaves,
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

  @Action(ReloadShipmentAfterConflict)
  reloadAfterConflict(
    ctx: StateContext<ShipmentDetailModel>,
    { id, operation, source }: ReloadShipmentAfterConflict,
  ): Observable<ShipmentDetail> | void {
    const state = ctx.getState();
    const key = saveMapKeys[operation];
    const canRefresh = source
      ? state[key][id] === 'saving'
      : state[key][id] === 'refresh-error' && !this.isSaving(state, id);
    if (state.id === id && canRefresh) {
      return this.refreshConflict(ctx, key, id);
    }
  }

  @Action(SetShipmentArchived)
  saveArchive(
    ctx: StateContext<ShipmentDetailModel>,
    action: SetShipmentArchived,
  ): Observable<ShipmentDetail> | void {
    const { id, archived, version } = action;
    const state = ctx.getState();
    if (this.isSaving(state, id) || state.archiveSavesById[id] === 'refresh-error') {
      return;
    }

    this.patchSave(ctx, 'archiveSavesById', id, 'saving');
    return this.trackSave(ctx, 'archive', action, this.service.setArchived(id, archived, version));
  }

  @Action(ResetShipmentDetailsEdit)
  resetDetailsEdit(ctx: StateContext<ShipmentDetailModel>, { id }: ResetShipmentDetailsEdit): void {
    const { detailSavesById } = ctx.getState();
    const { [id]: status, ...others } = detailSavesById;
    if (status && !saving(status)) {
      ctx.patchState({ detailSavesById: others });
    }
  }

  @Action(UpdateShipmentDetails)
  saveDetails(
    ctx: StateContext<ShipmentDetailModel>,
    action: UpdateShipmentDetails,
  ): Observable<ShipmentDetail> | void {
    const { id, changes, version } = action;
    const state = ctx.getState();
    if (this.isSaving(state, id) || state.detailSavesById[id] === 'refresh-error') {
      return;
    }

    this.patchSave(ctx, 'detailSavesById', id, 'saving');
    return this.trackSave(ctx, 'details', action, this.service.updateDetails(id, changes, version));
  }

  @Action(UpdateShipmentStatus)
  save(
    ctx: StateContext<ShipmentDetailModel>,
    action: UpdateShipmentStatus,
  ): Observable<ShipmentDetail> | void {
    const { id, status, version } = action;
    const state = ctx.getState();
    if (this.isSaving(state, id) || state.savesById[id] === 'refresh-error') {
      return;
    }

    this.patchSave(ctx, 'savesById', id, 'saving', undefined, {
      ...state.pendingStatusesById,
      [id]: status,
    });
    return this.trackSave(ctx, 'status', action, this.service.updateStatus(id, status, version));
  }

  private trackSave(
    ctx: StateContext<ShipmentDetailModel>,
    operation: ReloadShipmentAfterConflict['operation'],
    source: NonNullable<ReloadShipmentAfterConflict['source']>,
    request: Observable<ShipmentDetail>,
  ): Observable<ShipmentDetail> {
    const { id } = source;
    const key = saveMapKeys[operation];
    return request.pipe(
      tap((shipment) => this.finishSave(ctx, key, id, 'success', shipment)),
      catchError((error: unknown) => {
        if (!(error instanceof HttpErrorResponse) || error.status !== 409) {
          this.finishSave(ctx, key, id, 'error');
          return throwError(() => error);
        }
        if (ctx.getState().id !== id) {
          this.finishSave(ctx, key, id, 'conflict');
          return throwError(() => error);
        }

        return ctx.dispatch(new ReloadShipmentAfterConflict(id, operation, source)).pipe(
          ignoreElements(),
          catchError(() => EMPTY),
          concatWith(throwError(() => error)),
        );
      }),
    );
  }

  private refreshConflict(
    ctx: StateContext<ShipmentDetailModel>,
    key: SaveMapKey,
    id: string,
  ): Observable<ShipmentDetail> {
    const previous = ctx.getState().shipment;
    this.finishSave(ctx, key, id, 'refreshing');
    return this.service.getById(id).pipe(
      tap({
        next: (shipment) => {
          const latest = ctx.getState();
          const refresh = latest.shipment === previous ? shipment : undefined;
          this.patchSave(ctx, key, id, 'conflict', refresh);
        },
        error: () => this.patchSave(ctx, key, id, 'refresh-error'),
      }),
    );
  }

  private isSaving(state: ShipmentDetailModel, id: string): boolean {
    return saving(state.savesById[id]) || saving(state.detailSavesById[id]) ||
      saving(state.archiveSavesById[id]);
  }

  private finishSave(
    ctx: StateContext<ShipmentDetailModel>,
    key: SaveMapKey,
    id: string,
    status: SaveStatus,
    shipment?: ShipmentDetail,
  ): void {
    if (key === 'savesById') {
      const { [id]: pending, ...remaining } = ctx.getState().pendingStatusesById;
      this.patchSave(ctx, key, id, status, shipment, remaining);
    } else {
      this.patchSave(ctx, key, id, status, shipment);
    }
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
