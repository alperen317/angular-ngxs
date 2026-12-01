import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import {
  DEFAULT_SHIPMENT_PAGE_SIZE,
  type Shipment,
  type ShipmentStatus,
  type ShipmentsListResponse,
} from '../shipment.model';

@Injectable({ providedIn: 'root' })
export class ShipmentsService {
  private readonly http = inject(HttpClient);

  getById(id: string): Observable<Shipment> {
    return this.http.get<Shipment>(`/api/shipments/${encodeURIComponent(id)}`);
  }

  updateStatus(id: string, status: ShipmentStatus): Observable<Shipment> {
    return this.http.patch<Shipment>(`/api/shipments/${encodeURIComponent(id)}/status`, {
      status,
    });
  }

  list(
    status: ShipmentStatus | null,
    query: string,
    page: number,
    pageSize: number,
  ): Observable<ShipmentsListResponse> {
    const params: Record<string, string> = {};
    if (status !== null) {
      params['status'] = status;
    }
    if (query !== '') {
      params['q'] = query;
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
