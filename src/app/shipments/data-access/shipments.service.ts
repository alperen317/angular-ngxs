import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';

import type { Shipment } from '../shipment.model';

interface ShipmentsListResponse {
  readonly items: readonly Shipment[];
  readonly total: number;
}

@Injectable({ providedIn: 'root' })
export class ShipmentsService {
  private readonly http = inject(HttpClient);

  list(): Observable<readonly Shipment[]> {
    return this.http.get<ShipmentsListResponse>('/api/shipments').pipe(
      map(({ items }) => items),
    );
  }
}
