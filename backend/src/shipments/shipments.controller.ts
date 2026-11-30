import { BadRequestException, Controller, Get, ParseEnumPipe, Query } from '@nestjs/common';

import { shipmentStatuses, type ShipmentStatus, type ShipmentsListResponse } from './shipment.model';
import { ShipmentsService } from './shipments.service';

@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly shipments: ShipmentsService) {}

  @Get()
  list(
    @Query('q') query: unknown,
    @Query('status', new ParseEnumPipe(shipmentStatuses, { optional: true }))
    status?: ShipmentStatus,
  ): ShipmentsListResponse {
    if (query !== undefined && typeof query !== 'string') {
      throw new BadRequestException('The q parameter must be a single string.');
    }

    return this.shipments.list(status, query);
  }
}
