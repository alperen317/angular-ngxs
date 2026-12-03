import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { tap, type Observable } from 'rxjs';

import {
  DEFAULT_SHIPMENT_PAGE_SIZE,
  type CreateShipmentInput,
  type ShipmentDeliveryFilters,
  type ShipmentDetail,
  type ShipmentStatus,
  type ShipmentsListResponse,
  type UpdateShipmentDetailsInput,
  type Warehouse,
} from '../shipment.model';

@Injectable({ providedIn: 'root' })
export class ShipmentsService {
  private readonly http = inject(HttpClient);
  private readonly catalog = signal<readonly Warehouse[]>([
    { id: 'warehouse-1', label: 'Warehouse 1', location: null },
    { id: 'warehouse-2', label: 'Warehouse 2', location: null },
  ]);
  readonly warehouses = this.catalog.asReadonly();
  readonly warehouseLabel = (id: string): string => this.warehouses().find((row) => row.id === id)?.label ?? id;

  loadWarehouses(): Observable<readonly Warehouse[]> {
    return this.http.get<readonly Warehouse[]>('/api/shipments/warehouses')
      .pipe(tap((warehouses) => this.rememberWarehouses(warehouses)));
  }

  createWarehouse(label: string, location: string, latitude?: number, longitude?: number): Observable<Warehouse> {
    return this.http.post<Warehouse>('/api/shipments/warehouses', { label, location, latitude, longitude })
      .pipe(tap((warehouse) => this.rememberWarehouses([warehouse])));
  }

  updateWarehouseLocation(id: string, location: string, latitude?: number, longitude?: number): Observable<Warehouse> {
    return this.http.patch<Warehouse>(`/api/shipments/warehouses/${encodeURIComponent(id)}`, { location, latitude, longitude })
      .pipe(tap((warehouse) => this.rememberWarehouses([warehouse])));
  }

  private rememberWarehouses(warehouses: readonly Warehouse[]): void {
    this.catalog.update((existing) => {
      const byId = new Map(existing.map((warehouse) => [warehouse.id, warehouse]));
      for (const warehouse of warehouses) {
        byId.set(warehouse.id, warehouse);
      }
      return [...byId.values()].sort((a, b) => a.label.localeCompare(b.label));
    });
  }

  create(input: CreateShipmentInput): Observable<ShipmentDetail> {
    return this.http.post<ShipmentDetail>('/api/shipments', input);
  }

  createBatch(inputs: readonly CreateShipmentInput[]): Observable<readonly ShipmentDetail[]> {
    return this.http.post<readonly ShipmentDetail[]>('/api/shipments/batch', inputs);
  }

  getById(id: string): Observable<ShipmentDetail> {
    return this.http.get<ShipmentDetail>(`/api/shipments/${encodeURIComponent(id)}`);
  }

  updateDetails(id: string, changes: UpdateShipmentDetailsInput, version: number): Observable<ShipmentDetail> {
    return this.http.patch<ShipmentDetail>(`/api/shipments/${encodeURIComponent(id)}`, { ...changes, version });
  }

  updateStatus(id: string, status: ShipmentStatus, version: number): Observable<ShipmentDetail> {
    return this.http.patch<ShipmentDetail>(`/api/shipments/${encodeURIComponent(id)}/status`, {
      status,
      version,
    });
  }

  setArchived(id: string, archived: boolean, version: number): Observable<ShipmentDetail> {
    return this.http.patch<ShipmentDetail>(`/api/shipments/${encodeURIComponent(id)}/archive`, { archived, version });
  }

  list(
    status: ShipmentStatus | null,
    query: string,
    page: number,
    pageSize: number,
    archived: boolean,
    { warehouseId, deliveryFrom, deliveryTo, overdue, dueToday }: ShipmentDeliveryFilters,
  ): Observable<ShipmentsListResponse> {
    const params: Record<string, string> = {};
    if (archived) {
      params['archived'] = 'true';
    }
    if (status !== null) {
      params['status'] = status;
    }
    if (query !== '') {
      params['q'] = query;
    }
    if (warehouseId) {
      params['warehouseId'] = warehouseId;
    }
    if (deliveryFrom) {
      params['deliveryFrom'] = deliveryFrom;
    }
    if (deliveryTo) {
      params['deliveryTo'] = deliveryTo;
    }
    if (overdue) {
      params['overdue'] = 'true';
    } else if (dueToday) {
      params['dueToday'] = 'true';
    }
    if (page !== 1) {
      params['page'] = String(page);
    }
    if (pageSize !== DEFAULT_SHIPMENT_PAGE_SIZE) {
      params['pageSize'] = String(pageSize);
    }

    return this.http.get<ShipmentsListResponse>('/api/shipments', { params }).pipe(
      tap(({ warehouses }) => { if (warehouses) this.rememberWarehouses(warehouses); }),
    );
  }
}
