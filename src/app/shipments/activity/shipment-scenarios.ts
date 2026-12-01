import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { switchMap, throwError, timer } from 'rxjs';

type Failure = 'list' | 'status';
const scenarioDelay = 1800;

@Injectable({ providedIn: 'root' })
export class ShipmentScenarios {
  readonly slowList = signal(false);
  readonly nextFailure = signal<Failure | null>(null);
}

export const shipmentScenarioInterceptor: HttpInterceptorFn = (request, next) => {
  const list = request.method === 'GET' && request.url === '/api/shipments';
  const status = request.method === 'PATCH' && /^\/api\/shipments\/[^/]+\/status$/.test(request.url);
  if (!list && !status) {
    return next(request);
  }

  const { slowList, nextFailure } = inject(ShipmentScenarios);
  const failure = nextFailure();
  if (failure && failure === (list ? 'list' : 'status')) {
    nextFailure.set(null);
    return timer(scenarioDelay).pipe(switchMap(() => throwError(() => new HttpErrorResponse({
      url: request.urlWithParams,
      status: list ? 503 : 0,
      statusText: list ? 'Simulated service unavailable' : 'Simulated network error',
    }))));
  }

  return list && slowList()
    ? timer(scenarioDelay).pipe(switchMap(() => next(request)))
    : next(request);
};
