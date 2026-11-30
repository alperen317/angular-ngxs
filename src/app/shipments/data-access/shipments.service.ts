import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import type { Shipment } from '../shipment.model';

@Injectable({ providedIn: 'root' })
export class ShipmentsService {
  private readonly http = inject(HttpClient);

  list(): Observable<readonly Shipment[]> {
    return this.http.get<readonly Shipment[]>('shipments.json');
  }
}
