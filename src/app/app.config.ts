import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  isDevMode,
  provideBrowserGlobalErrorListeners,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { withNgxsReduxDevtoolsPlugin } from '@ngxs/devtools-plugin';
import { provideStore } from '@ngxs/store';

import { routes } from './app.routes';
import { withShipmentActivity } from './shipments/activity/shipment-activity';
import { shipmentScenarioInterceptor } from './shipments/activity/shipment-scenarios';
import { ShipmentDetailState } from './shipments/state/shipment-detail.state';
import { ShipmentsState } from './shipments/state/shipments.state';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideHttpClient(...(isDevMode() ? [withInterceptors([shipmentScenarioInterceptor])] : [])),
    provideStore(
      [ShipmentsState, ShipmentDetailState],
      { developmentMode: isDevMode() },
      ...(isDevMode() ? [withShipmentActivity()] : []),
      withNgxsReduxDevtoolsPlugin({ name: 'Angular NGXS', disabled: !isDevMode() }),
    ),
  ],
};
