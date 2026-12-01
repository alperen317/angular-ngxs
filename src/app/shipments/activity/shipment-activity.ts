import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActionStatus, Actions, Store, withNgxsPreboot } from '@ngxs/store';

import { ReloadShipmentAfterConflict, UpdateShipmentStatus } from '../state/shipment-detail.actions';
import { ShipmentDetailState } from '../state/shipment-detail.state';
import { LoadShipments } from '../state/shipments.actions';
import { ShipmentsState } from '../state/shipments.state';

type TrackedAction = LoadShipments | UpdateShipmentStatus | ReloadShipmentAfterConflict;
type Snapshot = Readonly<Record<string, string | number | null>>;

export interface ShipmentActivityEntry {
  readonly id: number;
  readonly action: string;
  readonly status: ActionStatus;
  readonly payload: LoadShipments | UpdateShipmentStatus | {
    readonly id: string;
    readonly operation: 'status' | 'details' | 'archive';
    readonly trigger: 'HTTP 409' | 'manual retry';
  };
  readonly causedBy: number | null;
  readonly timestamp: number;
  readonly duration: number | null;
  readonly before: Snapshot;
  readonly during: Snapshot | null;
  readonly after: Snapshot | null;
  readonly error: string | null;
}

const activityLimit = 20;

@Injectable({ providedIn: 'root' })
export class ShipmentActivity {
  private readonly store = inject(Store);
  private readonly activity = signal<readonly ShipmentActivityEntry[]>([]);
  private readonly pending = new WeakMap<TrackedAction, { id: number; start: number }>();
  private sequence = 0;
  readonly entries = this.activity.asReadonly();

  constructor() {
    inject(Actions).pipe(takeUntilDestroyed()).subscribe(({ action, status, error }) => {
      if (!(action instanceof LoadShipments || action instanceof UpdateShipmentStatus ||
        (action instanceof ReloadShipmentAfterConflict && action.operation === 'status'))) {
        return;
      }
      if (status === ActionStatus.Dispatched) {
        this.recordStart(action);
      } else {
        this.recordOutcome(action, status, error);
      }
    });
  }

  private recordStart(action: TrackedAction): void {
    const id = ++this.sequence;
    const reload = action instanceof ReloadShipmentAfterConflict ? action : null;
    const source = reload?.source;
    this.pending.set(action, { id, start: performance.now() });
    const entry: ShipmentActivityEntry = {
      id,
      action: action instanceof ReloadShipmentAfterConflict ? ReloadShipmentAfterConflict.type :
        action instanceof LoadShipments ? LoadShipments.type : UpdateShipmentStatus.type,
      status: ActionStatus.Dispatched,
      payload: action instanceof ReloadShipmentAfterConflict
        ? { id: action.id, operation: action.operation, trigger: source ? 'HTTP 409' : 'manual retry' }
        : action,
      causedBy: source instanceof UpdateShipmentStatus ? this.pending.get(source)?.id ?? null : null,
      timestamp: Date.now(),
      duration: null,
      before: this.snapshot(action),
      during: null,
      after: null,
      error: null,
    };
    this.activity.update((entries) => [entry, ...entries.slice(0, activityLimit - 1)]);
    // The synchronous handler writes loading and optimistic values after DISPATCHED.
    queueMicrotask(() => {
      if (this.pending.get(action)?.id !== id) {
        return;
      }
      const during = this.snapshot(action);
      this.activity.update((entries) =>
        entries.map((current) => current.id === id ? { ...current, during } : current),
      );
    });
  }

  private recordOutcome(action: TrackedAction, status: ActionStatus, error?: Error): void {
    const pending = this.pending.get(action);
    if (!pending) {
      return;
    }
    this.pending.delete(action);
    const duration = Math.round(performance.now() - pending.start);
    const after = this.snapshot(action);
    const failure = status !== ActionStatus.Errored ? null :
      error instanceof HttpErrorResponse ? (error.status ? `HTTP ${error.status}` : 'Network error') :
      'Action failed';
    this.activity.update((entries) => entries.map((entry) => entry.id === pending.id
      ? { ...entry, status, duration, after, error: failure }
      : entry));
  }

  private snapshot(action: TrackedAction): Snapshot {
    if (action instanceof LoadShipments) {
      return {
        loadStatus: this.store.selectSnapshot(ShipmentsState.loadStatus),
        total: this.store.selectSnapshot(ShipmentsState.total),
        trackingNumbers: this.store.selectSnapshot(ShipmentsState.items)
          .map((shipment) => shipment.trackingNumber).join(', '),
      };
    }
    const detail = this.store.selectSnapshot(ShipmentDetailState.view);
    const shipment = detail.shipment?.id === action.id ? detail.shipment : null;
    return {
      saveStatus: detail.savesById[action.id] ?? 'idle',
      pendingStatus: detail.pendingStatusesById[action.id] ?? null,
      confirmedStatus: shipment?.status ?? null,
      version: shipment?.version ?? null,
      historyCount: shipment?.history?.length ?? null,
    };
  }
}

export function withShipmentActivity() {
  // Subscribe before the state handlers so the start snapshot precedes their writes.
  return withNgxsPreboot(() => { inject(ShipmentActivity); });
}
