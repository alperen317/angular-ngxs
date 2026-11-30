import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';

import type { Shipment, ShipmentStatus } from '../shipment.model';

interface ShipmentsListResponse {
  readonly items: readonly Shipment[];
  readonly total: number;
}

@Injectable({ providedIn: 'root' })
export class ShipmentsService {
  private readonly http = inject(HttpClient);

  list(status: ShipmentStatus | null): Observable<readonly Shipment[]> {
    const params = status === null ? undefined : { status };

    return this.http
      .get<ShipmentsListResponse>('/api/shipments', { params })
      .pipe(map(({ items }) => items));
  }
}
