import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginator, type PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { Store } from '@ngxs/store';
import { debounceTime, distinctUntilChanged, filter, finalize, map, shareReplay, switchMap } from 'rxjs';

import {
  DEFAULT_SHIPMENT_PAGE_SIZE,
  shipmentStatusLabels,
  type ShipmentStatus,
} from '../shipment.model';
import {
  CreateShipment,
  LoadShipments,
  ResetShipmentCreation,
  SetStatusFilter,
} from '../state/shipments.actions';
import { ShipmentsState } from '../state/shipments.state';

const filterStatuses: readonly ShipmentStatus[] = [
  'PREPARING',
  'IN_TRANSIT',
  'DELAYED',
  'DELIVERED',
];

function readPositiveInteger(
  value: string | null,
  fallback: number,
  maximum = Number.MAX_SAFE_INTEGER,
): number {
  if (value === null || !/^\d+$/.test(value)) {
    return fallback;
  }

  const parsed = Number(value);
  return parsed >= 1 && parsed <= maximum ? parsed : fallback;
}

@Component({
  selector: 'app-shipments-page',
  imports: [
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatPaginator,
    MatSelectModule,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './shipments-page.html',
  styleUrl: './shipments-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShipmentsPage {
  private readonly store = inject(Store);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly visibleShipments = this.store.selectSignal(ShipmentsState.visibleItems);
  protected readonly selectedStatus = this.store.selectSignal(ShipmentsState.selectedStatus);
  protected readonly loadStatus = this.store.selectSignal(ShipmentsState.loadStatus);
  protected readonly total = this.store.selectSignal(ShipmentsState.total);
  protected readonly creationState = this.store.selectSignal(ShipmentsState.creation);
  protected readonly pagination = signal({ page: 1, pageSize: DEFAULT_SHIPMENT_PAGE_SIZE });
  protected readonly pageSizeOptions = [2, 10, 20, 50];
  protected readonly statusLabels = shipmentStatusLabels;
  protected readonly filterStatuses = filterStatuses;
  protected readonly searchControl = new FormControl('', { nonNullable: true });
  protected readonly showCreateForm = signal(false);
  protected readonly createForm = new FormGroup({
    originWarehouseId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    destinationCity: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(80)],
    }),
    estimatedDeliveryAt: new FormControl('', {
      nonNullable: true,
      validators: Validators.required,
    }),
  });

  constructor() {
    const routeQuery = this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => {
        const params = this.route.snapshot.queryParamMap;
        const status = params.get('status');
        return {
          status: filterStatuses.find((option) => option === status) ?? null,
          query: params.get('q')?.trim() ?? '',
          page: readPositiveInteger(params.get('page'), 1),
          pageSize: readPositiveInteger(params.get('pageSize'), DEFAULT_SHIPMENT_PAGE_SIZE, 50),
        };
      }),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    routeQuery
      .pipe(
        distinctUntilChanged(
          (previous, current) =>
            previous.status === current.status &&
            previous.query === current.query &&
            previous.page === current.page &&
            previous.pageSize === current.pageSize,
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ status, query, page, pageSize }) => {
        if (status !== this.selectedStatus()) {
          this.store.dispatch(new SetStatusFilter(status));
        }

        this.pagination.set({ page, pageSize });
        this.loadShipments(status, query, { page, pageSize });
      });

    routeQuery
      .pipe(
        map(({ query }) => query),
        distinctUntilChanged(),
        switchMap((query) => {
          this.searchControl.setValue(query, { emitEvent: false });
          return this.searchControl.valueChanges.pipe(
            map((value) => value.trim()),
            debounceTime(300),
            filter((value) => value !== query),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((query) => {
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { q: query || null, page: null },
          queryParamsHandling: 'merge',
          preserveFragment: true,
          replaceUrl: true,
        });
      });
  }

  protected openCreateForm(): void {
    this.store.dispatch(new ResetShipmentCreation());
    this.showCreateForm.set(true);
  }

  protected closeCreateForm(): void {
    this.createForm.reset();
    this.showCreateForm.set(false);
  }

  protected createShipment(): void {
    if (this.creationState().status === 'saving') {
      return;
    }
    this.createForm.markAllAsTouched();
    if (this.createForm.invalid) {
      return;
    }

    const { originWarehouseId, destinationCity, estimatedDeliveryAt } = this.createForm.getRawValue();
    const estimatedDelivery = new Date(`${estimatedDeliveryAt}+03:00`);
    if (!(estimatedDelivery.getTime() > Date.now())) {
      this.createForm.controls.estimatedDeliveryAt.setErrors({ future: true });
      return;
    }

    this.createForm.disable();
    this.store.dispatch(new CreateShipment({
      originWarehouseId,
      destinationCity: destinationCity.trim(),
      estimatedDeliveryAt: estimatedDelivery.toISOString(),
    })).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.createForm.enable()),
    ).subscribe({
      next: () => {
        this.closeCreateForm();
        this.loadShipments();
      },
      // The form stays open with the entered values for a retry.
      error: () => {},
    });
  }

  protected updateStatusQuery(status: ShipmentStatus | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { status, page: null },
      queryParamsHandling: 'merge',
      preserveFragment: true,
    });
  }

  protected onPageChange({ pageIndex, pageSize }: PageEvent): void {
    const page = pageSize === this.pagination().pageSize ? pageIndex + 1 : 1;
    this.updatePagination(page, pageSize);
  }

  private updatePagination(page: number, pageSize: number, replaceUrl = false): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        page: page === 1 ? null : page,
        pageSize: pageSize === DEFAULT_SHIPMENT_PAGE_SIZE ? null : pageSize,
      },
      queryParamsHandling: 'merge',
      preserveFragment: true,
      replaceUrl,
    });
  }

  protected loadShipments(
    status = this.selectedStatus(),
    query = this.route.snapshot.queryParamMap.get('q')?.trim() ?? '',
    { page, pageSize } = this.pagination(),
  ): void {
    this.store.dispatch(new LoadShipments(status, query, page, pageSize)).subscribe({
      next: () => {
        const total = this.total();
        const lastPage = Math.ceil(total / pageSize);
        if (total > 0 && page > lastPage) {
          this.updatePagination(lastPage, pageSize, true);
        }
      },
      // The action records the error for the template before notifying callers.
      error: () => {},
    });
  }
}
