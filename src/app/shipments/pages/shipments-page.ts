import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, isDevMode, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginator, type PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { Actions, Store, ofActionSuccessful } from '@ngxs/store';
import { debounceTime, distinctUntilChanged, filter, map, shareReplay, switchMap } from 'rxjs';

import { ShipmentActivityPanel } from '../activity/shipment-activity-panel';
import { BulkShipmentDraft } from '../components/bulk-shipment-draft';
import { ShipmentInputForm } from '../components/shipment-input-form';
import { ShipmentOperations } from '../components/shipment-operations';
import { WarehouseOverdueChart } from '../components/warehouse-overdue-chart';
import { WarehouseCreateForm } from '../components/warehouse-create-form';
import { ShipmentsService } from '../data-access/shipments.service';
import {
  ShipmentDateTimePipe,
  calendarDateFromIsoDay,
  displayIsoDay,
  isoDayFromCalendarDate,
  readIsoDay,
  shipmentCalendarProviders,
} from '../shipment-date';
import {
  DEFAULT_SHIPMENT_PAGE_SIZE,
  sameShipmentDeliveryFields,
  shipmentStatusLabels,
  type CreateShipmentInput,
  type ShipmentDeliveryFilters,
  type ShipmentStatus,
  type Warehouse,
} from '../shipment.model';
import { SetShipmentArchived } from '../state/shipment-detail.actions';
import {
  CreateShipment,
  CreateShipmentsBatch,
  ResetBatchCreation,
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

type FilterKey = 'status' | 'warehouseId' | 'deliveryFrom' | 'deliveryTo' | 'overdue' | 'dueToday' | 'q';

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
    MatDatepickerModule,
    MatFormFieldModule,
    MatInputModule,
    MatPaginator,
    MatSelectModule,
    ReactiveFormsModule,
    RouterLink,
    ShipmentActivityPanel,
    BulkShipmentDraft,
    ShipmentInputForm,
    ShipmentOperations,
    WarehouseOverdueChart,
    WarehouseCreateForm,
    ShipmentDateTimePipe,
  ],
  providers: shipmentCalendarProviders,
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
  protected readonly archived = this.store.selectSignal(ShipmentsState.archived);
  protected readonly loadStatus = this.store.selectSignal(ShipmentsState.loadStatus);
  protected readonly total = this.store.selectSignal(ShipmentsState.total);
  protected readonly creationState = this.store.selectSignal(ShipmentsState.creation);
  protected readonly batchCreation = this.store.selectSignal(ShipmentsState.batchCreation);
  protected readonly pagination = signal({ page: 1, pageSize: DEFAULT_SHIPMENT_PAGE_SIZE });
  protected readonly pageSizeOptions = [2, 10, 20, 50];
  protected readonly statusLabels = shipmentStatusLabels;
  protected readonly filterStatuses = filterStatuses;
  private readonly shipmentService = inject(ShipmentsService);
  protected readonly warehouses = this.shipmentService.warehouses;
  protected readonly warehouseLabel = this.shipmentService.warehouseLabel;
  protected readonly deliveryFilters = this.store.selectSignal(ShipmentsState.deliveryFilters);
  protected readonly priorities = this.store.selectSignal(ShipmentsState.priorities);
  protected readonly showFilters = signal(false);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly overviewBreakpoint = '(max-width: 62rem)';
  private readonly compactOverview = toSignal(
    this.breakpoints.observe(this.overviewBreakpoint).pipe(map(({ matches }) => matches)),
    { initialValue: this.breakpoints.isMatched(this.overviewBreakpoint) },
  );
  private readonly overviewPreference = signal<boolean | null>(null);
  protected readonly overviewExpanded = computed(() =>
    this.overviewPreference() ?? !this.compactOverview(),
  );
  protected readonly activityEnabled = isDevMode();
  protected readonly showActivity = signal(false);
  private readonly appliedSearch = signal('');
  private readonly warehouseOverdueCounts = this.store.selectSignal(ShipmentsState.warehouseOverdueCounts);
  protected readonly appliedFilters = computed(() => {
    const status = this.selectedStatus();
    const search = this.appliedSearch();
    const { warehouseId, deliveryFrom, deliveryTo, overdue } = this.deliveryFilters();
    const filters: { key: FilterKey; label: string; detail?: string }[] = [];
    if (search) filters.push({ key: 'q', label: `Search: ${search}` });
    if (status) filters.push({ key: 'status', label: shipmentStatusLabels[status] });
    if (warehouseId) {
      const counts = overdue && this.loadStatus() === 'success' ? this.warehouseOverdueCounts() : null;
      filters.push({
        key: 'warehouseId',
        label: this.warehouseLabel(warehouseId),
        detail: counts ? `${counts[warehouseId] ?? 0} overdue` : undefined,
      });
    }
    if (deliveryFrom) filters.push({ key: 'deliveryFrom', label: `From ${displayIsoDay(deliveryFrom)}` });
    if (deliveryTo) filters.push({ key: 'deliveryTo', label: `To ${displayIsoDay(deliveryTo)}` });
    const priority = this.priorities().active;
    if (priority) filters.push({
      key: priority,
      label: priority === 'overdue' ? 'Overdue only' : 'Due today',
    });
    return filters;
  });
  protected readonly deliveryForm = new FormGroup({
    warehouseId: new FormControl('', { nonNullable: true }),
    deliveryFrom: new FormControl<Date | null>(null),
    deliveryTo: new FormControl<Date | null>(null),
  });
  protected readonly invalidDeliveryRange = signal(false);
  protected readonly searchControl = new FormControl('', { nonNullable: true });
  protected readonly showCreateForm = signal(false);
  protected readonly showBulkDraft = signal(false);
  protected readonly showWarehouseForm = signal(false);
  protected readonly createdWarehouse = signal<Warehouse | null>(null);
  protected readonly editingWarehouse = signal<Warehouse | null>(null);
  protected readonly warehouseWasEdited = signal(false);

  constructor() {
    const routeQuery = this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.readRouteQuery()),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    routeQuery
      .pipe(
        distinctUntilChanged(
          (previous, current) =>
            previous.status === current.status &&
            previous.archived === current.archived &&
            sameShipmentDeliveryFields(previous.delivery, current.delivery) &&
            previous.delivery.overdue === current.delivery.overdue &&
            previous.delivery.dueToday === current.delivery.dueToday &&
            previous.query === current.query &&
            previous.page === current.page &&
            previous.pageSize === current.pageSize,
        ),
        takeUntilDestroyed(),
      )
      .subscribe((request) => {
        const { status, page, pageSize } = request;
        if (status !== this.selectedStatus()) {
          this.store.dispatch(new SetStatusFilter(status));
        }
        this.pagination.set({ page, pageSize });
        this.loadShipments(request);
      });

    routeQuery.pipe(
      map(({ delivery }) => delivery),
      distinctUntilChanged(sameShipmentDeliveryFields),
      takeUntilDestroyed(),
    ).subscribe(({ warehouseId, deliveryFrom, deliveryTo }) => {
      this.deliveryForm.setValue({
        warehouseId: warehouseId ?? '',
        deliveryFrom: calendarDateFromIsoDay(deliveryFrom),
        deliveryTo: calendarDateFromIsoDay(deliveryTo),
      });
      this.invalidDeliveryRange.set(false);
    });

    routeQuery
      .pipe(
        map(({ query }) => query),
        distinctUntilChanged(),
        switchMap((query) => {
          this.appliedSearch.set(query);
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

    inject(Actions).pipe(
      ofActionSuccessful(SetShipmentArchived),
      takeUntilDestroyed(),
    ).subscribe(() => this.loadShipments());
  }

  private readRouteQuery() {
    const params = this.route.snapshot.queryParamMap;
    const status = params.get('status');
    const warehouseParam = params.get('warehouseId');
    const warehouseId = warehouseParam && /^warehouse-[a-z0-9-]+$/.test(warehouseParam)
      ? warehouseParam : undefined;
    const deliveryFrom = readIsoDay(params.get('deliveryFrom'));
    const deliveryTo = readIsoDay(params.get('deliveryTo'));
    const reversed = !!(deliveryFrom && deliveryTo && deliveryFrom > deliveryTo);
    const overdue = params.get('overdue') === 'true';
    const delivery: ShipmentDeliveryFilters = {
      warehouseId,
      deliveryFrom: reversed ? undefined : deliveryFrom,
      deliveryTo: reversed ? undefined : deliveryTo,
      overdue,
      dueToday: !overdue && params.get('dueToday') === 'true',
    };
    return {
      status: filterStatuses.find((option) => option === status) ?? null,
      archived: params.get('archived') === 'true',
      query: params.get('q')?.trim() ?? '',
      page: readPositiveInteger(params.get('page'), 1),
      pageSize: readPositiveInteger(params.get('pageSize'), DEFAULT_SHIPMENT_PAGE_SIZE, 50),
      delivery,
    };
  }

  protected openCreateForm(): void {
    this.store.dispatch([new ResetShipmentCreation(), new ResetBatchCreation()]);
    this.showCreateForm.set(true);
  }

  protected closeCreateForm(): void {
    this.showCreateForm.set(false);
  }

  protected openBulkDraft(): void {
    this.store.dispatch([new ResetBatchCreation(), new ResetShipmentCreation()]);
    this.showBulkDraft.set(true);
  }

  protected warehouseCreated(warehouse: Warehouse): void {
    this.warehouseWasEdited.set(this.editingWarehouse() !== null);
    this.createdWarehouse.set(warehouse);
    this.closeWarehouseForm();
  }

  protected closeWarehouseForm(): void {
    this.showWarehouseForm.set(false);
    this.editingWarehouse.set(null);
  }

  protected saveBulkDraft(inputs: readonly CreateShipmentInput[]): void {
    if (this.batchCreation().status === 'saving') {
      return;
    }
    this.store.dispatch(new CreateShipmentsBatch(inputs)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.showBulkDraft.set(false);
        this.loadShipments();
      },
      error: () => {},
    });
  }

  protected createShipment(input: CreateShipmentInput): void {
    if (this.creationState().status === 'saving') {
      return;
    }
    this.store.dispatch(new CreateShipment(input)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.closeCreateForm();
        this.loadShipments();
      },
      // The form stays open with the entered values for a retry.
      error: () => {},
    });
  }

  protected updateStatusQuery(status: ShipmentStatus | null): void {
    this.updateFilterQuery({ status });
  }

  protected filterOverdueWarehouse(warehouseId: string | null): void {
    this.updateFilterQuery({ warehouseId, overdue: 'true', dueToday: null });
  }

  protected updateArchiveQuery(archived: boolean): void {
    this.updateFilterQuery({ archived: archived ? 'true' : null });
  }

  protected toggleFilters(): void {
    this.showFilters.update((open) => !open);
  }

  protected removeFilter(key: FilterKey): void {
    this.updateFilterQuery({ [key]: null });
  }

  protected clearFilters(): void {
    this.updateFilterQuery(Object.fromEntries(this.appliedFilters().map(({ key }) => [key, null])));
  }

  protected toggleOverview(): void {
    this.overviewPreference.set(!this.overviewExpanded());
  }

  protected applyDeliveryFilters(): void {
    this.deliveryForm.markAllAsTouched();
    const { warehouseId, deliveryFrom, deliveryTo } = this.deliveryForm.getRawValue();
    const from = isoDayFromCalendarDate(deliveryFrom);
    const to = isoDayFromCalendarDate(deliveryTo);
    const reversed = !!(from && to && from > to);
    this.invalidDeliveryRange.set(reversed);
    if (this.deliveryForm.invalid || reversed) {
      return;
    }
    this.updateFilterQuery({
      warehouseId: warehouseId || null,
      deliveryFrom: from ?? null,
      deliveryTo: to ?? null,
    });
  }

  protected toggleOverdue(): void {
    this.togglePriority('overdue');
  }

  protected togglePriority(priority: 'overdue' | 'dueToday'): void {
    const selected = this.priorities().active === priority ? null : priority;
    this.updateFilterQuery({
      overdue: selected === 'overdue' ? 'true' : null,
      dueToday: selected === 'dueToday' ? 'true' : null,
    });
  }

  protected clearDeliveryFilters(): void {
    this.deliveryForm.reset();
    this.invalidDeliveryRange.set(false);
    this.updateFilterQuery({
      warehouseId: null, deliveryFrom: null, deliveryTo: null, overdue: null, dueToday: null,
    });
  }

  private updateFilterQuery(params: Record<string, string | null>): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...params, page: null },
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

  protected loadShipments({ status, query, page, pageSize, archived, delivery } = this.readRouteQuery()): void {
    this.store.dispatch(new LoadShipments(status, query, page, pageSize, archived, delivery)).subscribe({
      next: () => {
        const total = this.total();
        const lastPage = Math.max(1, Math.ceil(total / pageSize));
        if (page > lastPage) {
          this.updatePagination(lastPage, pageSize, true);
        }
      },
      // The action records the error for the template before notifying callers.
      error: () => {},
    });
  }
}
