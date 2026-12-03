import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, isDevMode, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatOption, MatSelect } from '@angular/material/select';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Store } from '@ngxs/store';
import { distinctUntilChanged, filter, map } from 'rxjs';

import { ShipmentActivityPanel } from '../activity/shipment-activity-panel';
import { ShipmentInputForm } from '../components/shipment-input-form';
import { ShipmentLocationMap } from '../components/shipment-location-map';
import { ShipmentsService } from '../data-access/shipments.service';
import { ShipmentDateTimePipe } from '../shipment-date';
import {
  shipmentStatusLabels,
  type CreateShipmentInput,
  type ShipmentDetail,
  type ShipmentStatus,
  type UpdateShipmentDetailsInput,
} from '../shipment.model';
import {
  LoadShipmentDetail,
  ReloadShipmentAfterConflict,
  ResetShipmentDetailsEdit,
  SetShipmentArchived,
  UpdateShipmentDetails,
  UpdateShipmentStatus,
} from '../state/shipment-detail.actions';
import { ShipmentDetailState } from '../state/shipment-detail.state';

const nextStatuses: Readonly<Record<ShipmentStatus, readonly ShipmentStatus[]>> = {
  PREPARING: ['IN_TRANSIT'],
  IN_TRANSIT: ['DELAYED', 'DELIVERED'],
  DELAYED: ['IN_TRANSIT', 'DELIVERED'],
  DELIVERED: [],
};

@Component({
  selector: 'app-shipment-detail-page',
  imports: [
    ShipmentDateTimePipe, MatButton, MatFormField, MatLabel, MatOption, MatSelect, ReactiveFormsModule,
    RouterLink, ShipmentInputForm, ShipmentLocationMap, ShipmentActivityPanel,
  ],
  templateUrl: './shipment-detail-page.html',
  styleUrl: './shipment-detail-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShipmentDetailPage {
  private readonly route = inject(ActivatedRoute);
  private readonly store = inject(Store);
  private readonly shipmentService = inject(ShipmentsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly conflictAlert = viewChild<ElementRef<HTMLElement>>('conflictAlert');
  private readonly editHeading = viewChild<ElementRef<HTMLElement>>('editHeading');

  protected readonly view = this.store.selectSignal(ShipmentDetailState.view);
  protected readonly activityEnabled = isDevMode();
  protected readonly showActivity = signal(false);
  protected readonly displayedStatus = this.store.selectSignal(ShipmentDetailState.displayedStatus);
  protected readonly saveStatus = this.store.selectSignal(ShipmentDetailState.saveStatus);
  protected readonly statusSavePending = computed(() =>
    this.saveStatus() === 'saving' || this.saveStatus() === 'refreshing',
  );
  protected readonly detailSaveStatus = this.store.selectSignal(ShipmentDetailState.detailSaveStatus);
  protected readonly archiveSaveStatus = this.store.selectSignal(ShipmentDetailState.archiveSaveStatus);
  protected readonly detailSavePending = computed(() =>
    this.detailSaveStatus() === 'saving' || this.detailSaveStatus() === 'refreshing',
  );
  protected readonly archiveSavePending = computed(() =>
    this.archiveSaveStatus() === 'saving' || this.archiveSaveStatus() === 'refreshing',
  );
  protected readonly mutationPending = computed(() =>
    this.statusSavePending() || this.detailSavePending() || this.archiveSavePending(),
  );
  protected readonly editingShipment = signal<ShipmentDetail | null>(null);
  protected readonly statusLabels = shipmentStatusLabels;
  protected readonly warehouseLabel = this.shipmentService.warehouseLabel;
  protected readonly warehouseLocation = (id: string) =>
    this.shipmentService.warehouses().find((warehouse) => warehouse.id === id)?.location;
  protected readonly statusControl = new FormControl<ShipmentStatus | null>(null);
  protected readonly statusForm = new FormGroup({ status: this.statusControl });
  private readonly shipment = computed(() => this.view().shipment);
  protected readonly latestHistory = computed(() => this.shipment()?.history?.slice().reverse());
  protected readonly mapWarehouse = computed(() => {
    const shipment = this.shipment();
    return shipment?.originWarehouse ?? this.shipmentService.warehouses()
      .find((warehouse) => warehouse.id === shipment?.originWarehouseId) ?? null;
  });
  private readonly shipmentId = computed(() => this.view().id);
  protected readonly nextStatuses = computed(() => {
    const shipment = this.shipment();
    return shipment === null ? [] : nextStatuses[shipment.status];
  });

  constructor() {
    effect(() => this.conflictAlert()?.nativeElement.focus());
    effect(() => this.editHeading()?.nativeElement.focus());

    let draftShipmentId: string | null = null;
    effect(() => {
      const id = this.shipmentId();
      const allowed = this.nextStatuses();
      const draft = this.statusControl.value;
      if (id !== draftShipmentId || (draft !== null && !allowed.includes(draft))) {
        this.statusControl.reset(null, { emitEvent: false });
      }
      draftShipmentId = id;
    });

    this.route.paramMap.pipe(
      map((params) => params.get('id')),
      filter((id): id is string => id !== null),
      distinctUntilChanged(),
      takeUntilDestroyed(),
    ).subscribe((id) => {
      this.closeEdit();
      this.load(id);
    });
  }

  protected load(id: string): void {
    this.store.dispatch(new LoadShipmentDetail(id)).subscribe({
      next: () => {
        const warehouseId = this.shipment()?.originWarehouseId;
        if (warehouseId && this.warehouseLabel(warehouseId) === warehouseId) {
          this.shipmentService.loadWarehouses().pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({ error: () => {} });
        }
      },
      // The state translates HTTP failures into view states.
      error: () => {},
    });
  }

  protected openEdit(shipment: ShipmentDetail): void {
    this.store.dispatch(new ResetShipmentDetailsEdit(shipment.id));
    this.editingShipment.set(shipment);
  }

  protected closeEdit(): void {
    this.editingShipment.set(null);
  }

  protected saveDetails(draft: CreateShipmentInput): void {
    const original = this.editingShipment();
    const current = this.shipment();
    if (!original || !current || current.id !== original.id || current.archivedAt ||
        this.mutationPending() || this.detailSaveStatus() === 'refresh-error') {
      return;
    }
    const changes: UpdateShipmentDetailsInput = {
      ...(draft.originWarehouseId !== original.originWarehouseId && {
        originWarehouseId: draft.originWarehouseId,
      }),
      ...(draft.destinationCity !== original.destinationCity && {
        destinationCity: draft.destinationCity,
      }),
      ...((draft.destinationLatitude ?? null) !== (original.destinationLatitude ?? null) ||
          (draft.destinationLongitude ?? null) !== (original.destinationLongitude ?? null) ||
          (draft.destinationAddress ?? null) !== (original.destinationAddress ?? null) ? {
        destinationLatitude: draft.destinationLatitude ?? null,
        destinationLongitude: draft.destinationLongitude ?? null,
        destinationAddress: draft.destinationAddress ?? null,
      } : {}),
      ...(draft.estimatedDeliveryAt !== original.estimatedDeliveryAt && {
        estimatedDeliveryAt: draft.estimatedDeliveryAt,
      }),
    };
    if (!Object.keys(changes).length) {
      this.closeEdit();
      return;
    }
    this.store.dispatch(new UpdateShipmentDetails(original.id, changes, current.version))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          if (this.editingShipment() === original) {
            this.closeEdit();
          }
        },
        // The original facts and the form draft are both preserved on failure.
        error: () => {},
      });
  }

  protected setArchived(id: string, archived: boolean): void {
    const shipment = this.shipment();
    if (!shipment || shipment.id !== id || this.mutationPending() ||
        this.archiveSaveStatus() === 'refresh-error' || (this.editingShipment() && !shipment.archivedAt)) {
      return;
    }
    this.store.dispatch(new SetShipmentArchived(id, archived, shipment.version)).subscribe({
      // A failed request leaves the shipment and its previous archive setting in place.
      error: () => {},
    });
  }

  protected reloadAfterConflict(id: string, operation: ReloadShipmentAfterConflict['operation']): void {
    this.store.dispatch(new ReloadShipmentAfterConflict(id, operation)).subscribe({ error: () => {} });
  }

  protected save(id: string): void {
    const status = this.statusControl.value;
    const shipment = this.shipment();
    if (
      !shipment || shipment.id !== id || shipment.archivedAt ||
      status === null ||
      this.mutationPending() ||
      this.saveStatus() === 'refresh-error' ||
      this.editingShipment() !== null ||
      !this.nextStatuses().includes(status)
    ) {
      return;
    }

    this.store.dispatch(new UpdateShipmentStatus(id, status, shipment.version)).subscribe({
      // The form stays populated when the request fails.
      error: () => {},
    });
  }
}
