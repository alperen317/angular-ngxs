import { Controller, Get, ParseEnumPipe, Query } from '@nestjs/common';

import { shipmentStatuses, type ShipmentStatus, type ShipmentsListResponse } from './shipment.model';
import { ShipmentsService } from './shipments.service';

@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly shipments: ShipmentsService) {}

  @Get()
  list(
    @Query('status', new ParseEnumPipe(shipmentStatuses, { optional: true }))
    status?: ShipmentStatus,
  ): ShipmentsListResponse {
    return this.shipments.list(status);
  }
}
