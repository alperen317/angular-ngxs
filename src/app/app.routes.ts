import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Shipments | Angular NGXS',
    loadComponent: () =>
      import('./shipments/pages/shipments-page').then((module) => module.ShipmentsPage),
  },
  {
    path: 'shipments/:id',
    title: 'Shipment details | Angular NGXS',
    loadComponent: () =>
      import('./shipments/pages/shipment-detail-page').then((module) => module.ShipmentDetailPage),
  },
];
