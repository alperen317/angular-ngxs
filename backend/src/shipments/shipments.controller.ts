import {
  BadRequestException,
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  NotFoundException,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  Patch,
  Query,
} from '@nestjs/common';

import {
  shipmentStatuses,
  type ShipmentDetail,
  type ShipmentStatus,
  type ShipmentsListResponse,
} from './shipment.model';
import { ShipmentsService } from './shipments.service';

@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly shipments: ShipmentsService) {}

  @Get()
  list(
    @Query('q') query: unknown,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('pageSize', new DefaultValuePipe(10), ParseIntPipe) pageSize: number,
    @Query('status', new ParseEnumPipe(shipmentStatuses, { optional: true }))
    status?: ShipmentStatus,
  ): ShipmentsListResponse {
    if (query !== undefined && typeof query !== 'string') {
      throw new BadRequestException('The q parameter must be a single string.');
    }
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new BadRequestException('The page parameter must be a positive integer.');
    }
    if (pageSize < 1 || pageSize > 50) {
      throw new BadRequestException('The pageSize parameter must be between 1 and 50.');
    }

    return this.shipments.list({ status, query, page, pageSize });
  }

  @Get(':id')
  detail(@Param('id') id: string): ShipmentDetail {
    const shipment = this.shipments.findById(id);
    if (!shipment) {
      throw new NotFoundException('Shipment not found.');
    }

    return shipment;
  }

  @Patch(':id/status')
  updateStatus(
    @Param('id') id: string,
    @Body('status', new ParseEnumPipe(shipmentStatuses)) status: ShipmentStatus,
  ): ShipmentDetail {
    return this.shipments.updateStatus(id, status);
  }
}
