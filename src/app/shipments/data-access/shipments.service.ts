import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import {
  DEFAULT_SHIPMENT_PAGE_SIZE,
  type CreateShipmentInput,
  type ShipmentDeliveryFilters,
  type ShipmentDetail,
  type ShipmentStatus,
  type ShipmentsListResponse,
  type UpdateShipmentDetailsInput,
} from '../shipment.model';

@Injectable({ providedIn: 'root' })
export class ShipmentsService {
  private readonly http = inject(HttpClient);

  create(input: CreateShipmentInput): Observable<ShipmentDetail> {
    return this.http.post<ShipmentDetail>('/api/shipments', input);
  }

  getById(id: string): Observable<ShipmentDetail> {
    return this.http.get<ShipmentDetail>(`/api/shipments/${encodeURIComponent(id)}`);
  }

  updateDetails(id: string, changes: UpdateShipmentDetailsInput): Observable<ShipmentDetail> {
    return this.http.patch<ShipmentDetail>(`/api/shipments/${encodeURIComponent(id)}`, changes);
  }

  updateStatus(id: string, status: ShipmentStatus): Observable<ShipmentDetail> {
    return this.http.patch<ShipmentDetail>(`/api/shipments/${encodeURIComponent(id)}/status`, {
      status,
    });
  }

  setArchived(id: string, archived: boolean): Observable<ShipmentDetail> {
    return this.http.patch<ShipmentDetail>(`/api/shipments/${encodeURIComponent(id)}/archive`, { archived });
  }

  list(
    status: ShipmentStatus | null,
    query: string,
    page: number,
    pageSize: number,
    archived: boolean,
    { warehouseId, deliveryFrom, deliveryTo, overdue }: ShipmentDeliveryFilters,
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
    }
    if (page !== 1) {
      params['page'] = String(page);
    }
    if (pageSize !== DEFAULT_SHIPMENT_PAGE_SIZE) {
      params['pageSize'] = String(pageSize);
    }

    return this.http.get<ShipmentsListResponse>('/api/shipments', { params });
  }
}
