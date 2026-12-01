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
  Post,
  Query,
} from '@nestjs/common';

import {
  shipmentStatuses,
  type CreateShipmentInput,
  type ShipmentDetail,
  type ShipmentStatus,
  type ShipmentsListResponse,
} from './shipment.model';
import { ShipmentsService } from './shipments.service';

function parseCreateShipment(body: unknown): CreateShipmentInput {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new BadRequestException('A shipment object is required.');
  }

  const { originWarehouseId, destinationCity, estimatedDeliveryAt } = body as Record<string, unknown>;
  if (originWarehouseId !== 'warehouse-1' && originWarehouseId !== 'warehouse-2') {
    throw new BadRequestException('Select a valid origin warehouse.');
  }
  const city = typeof destinationCity === 'string' ? destinationCity.trim() : '';
  if (!city || city.length > 80) {
    throw new BadRequestException('Destination city must contain 1 to 80 characters.');
  }
  const utcFormat = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
  if (typeof estimatedDeliveryAt !== 'string' || !utcFormat.test(estimatedDeliveryAt)) {
    throw new BadRequestException('Use an ISO 8601 UTC estimated delivery timestamp.');
  }
  const deliveryTime = new Date(estimatedDeliveryAt);
  const normalizedInput = estimatedDeliveryAt.includes('.')
    ? estimatedDeliveryAt
    : estimatedDeliveryAt.replace('Z', '.000Z');
  if (!(deliveryTime.getTime() > Date.now()) || deliveryTime.toISOString() !== normalizedInput) {
    throw new BadRequestException('Estimated delivery must be a valid time in the future.');
  }
  return { originWarehouseId, destinationCity: city, estimatedDeliveryAt: normalizedInput };
}

@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly shipments: ShipmentsService) {}

  @Post()
  create(@Body() body: unknown): ShipmentDetail {
    return this.shipments.create(parseCreateShipment(body));
  }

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
