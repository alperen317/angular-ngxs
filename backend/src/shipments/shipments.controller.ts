import { Controller, Get } from '@nestjs/common';

import type { ShipmentsListResponse } from './shipment.model';
import { ShipmentsService } from './shipments.service';

@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly shipments: ShipmentsService) {}

  @Get()
  list(): ShipmentsListResponse {
    return this.shipments.list();
  }
}
