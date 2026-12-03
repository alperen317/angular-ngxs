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
  type Warehouse,
  type ShipmentStatus,
  type ShipmentsListResponse,
  type UpdateShipmentDetailsInput,
} from './shipment.model';
import { ShipmentsService } from './shipments.service';
import { resolvePublicPlace, searchPublicPlaces } from './place-search';

function readShipmentPayload(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new BadRequestException('A shipment object is required.');
  }

  return body as Record<string, unknown>;
}

type WarehouseLookup = (id: string) => boolean;

function parseCoordinates(latitude: unknown, longitude: unknown): [number | null, number | null] {
  if (latitude == null && longitude == null) return [null, null];
  if (typeof latitude !== 'number' || typeof longitude !== 'number' ||
    !(Math.abs(latitude) <= 90) || !(Math.abs(longitude) <= 180)) {
    throw new BadRequestException('Enter a valid latitude and longitude.');
  }
  return [latitude, longitude];
}

function parseDestination(payload: Record<string, unknown>): Partial<CreateShipmentInput> {
  if (!['destinationAddress', 'destinationLatitude', 'destinationLongitude'].some((key) => key in payload)) return {};
  const [destinationLatitude, destinationLongitude] = parseCoordinates(payload.destinationLatitude, payload.destinationLongitude);
  const destinationAddress = payload.destinationAddress == null ? null : parseWarehouseLocation(payload.destinationAddress);
  return { destinationAddress, destinationLatitude, destinationLongitude };
}

function parseWarehouseLocation(input: unknown): string {
  const location = typeof input === 'string' ? input.trim() : '';
  if (!location || location.length > 200) {
    throw new BadRequestException('Enter a warehouse location of up to 200 characters.');
  }
  return location;
}

function parseCreateShipment(body: unknown, exists: WarehouseLookup): CreateShipmentInput {
  const payload = readShipmentPayload(body);
  return {
    originWarehouseId: parseWarehouse(payload.originWarehouseId, exists),
    destinationCity: parseCity(payload.destinationCity),
    estimatedDeliveryAt: parseDeliveryTime(payload.estimatedDeliveryAt),
    ...parseDestination(payload),
  };
}

function parseWarehouse(input: unknown, exists: WarehouseLookup): string {
  if (typeof input !== 'string' || !exists(input)) {
    throw new BadRequestException('Select a valid origin warehouse.');
  }
  return input;
}

function parseVersion(input: unknown): number {
  if (typeof input !== 'number' || !Number.isSafeInteger(input) || input < 1) {
    throw new BadRequestException('Provide the positive integer version from the shipment detail.');
  }
  return input;
}

function parseCity(input: unknown): string {
  const city = typeof input === 'string' ? input.trim() : '';
  if (!city || city.length > 80) {
    throw new BadRequestException('Destination city must contain 1 to 80 characters.');
  }
  return city;
}

function parseDeliveryTime(input: unknown): string {
  const utcFormat = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
  if (typeof input !== 'string' || !utcFormat.test(input)) {
    throw new BadRequestException('Use an ISO 8601 UTC estimated delivery timestamp.');
  }
  const deliveryTime = new Date(input);
  const normalizedInput = input.includes('.') ? input : input.replace('Z', '.000Z');
  if (!(deliveryTime.getTime() > Date.now()) || deliveryTime.toISOString() !== normalizedInput) {
    throw new BadRequestException('Estimated delivery must be a valid time in the future.');
  }
  return normalizedInput;
}

function parseDeliveryDay(input: unknown, parameter: string): string | undefined {
  if (input === undefined) {
    return undefined;
  }
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const date = new Date(`${input}T00:00:00Z`);
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === input) {
      return input;
    }
  }
  throw new BadRequestException(`The ${parameter} parameter must be a valid YYYY-MM-DD date.`);
}

function parseOptionalFlag(input: unknown, parameter: string): boolean {
  if (input !== undefined && input !== 'true' && input !== 'false') {
    throw new BadRequestException(`The ${parameter} parameter must be true or false.`);
  }
  return input === 'true';
}

function parseDetailsPatch(body: unknown, exists: WarehouseLookup): UpdateShipmentDetailsInput {
  const payload = readShipmentPayload(body);
  const fields = Object.keys(payload);
  const editableFields = ['originWarehouseId', 'destinationCity', 'estimatedDeliveryAt',
    'destinationAddress', 'destinationLatitude', 'destinationLongitude'];
  if (!fields.length || fields.some((field) => !editableFields.includes(field))) {
    throw new BadRequestException('Provide at least one editable shipment field.');
  }

  return {
    ...(payload.destinationCity !== undefined && !('destinationLatitude' in payload) && {
      destinationAddress: null, destinationLatitude: null, destinationLongitude: null,
    }),
    ...parseDestination(payload),
    ...('originWarehouseId' in payload && {
      originWarehouseId: parseWarehouse(payload.originWarehouseId, exists),
    }),
    ...('destinationCity' in payload && { destinationCity: parseCity(payload.destinationCity) }),
    ...('estimatedDeliveryAt' in payload && {
      estimatedDeliveryAt: parseDeliveryTime(payload.estimatedDeliveryAt),
    }),
  };
}

@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly shipments: ShipmentsService) {}

  @Post()
  create(@Body() body: unknown): ShipmentDetail {
    return this.shipments.create(parseCreateShipment(body, this.shipments.warehouseExists));
  }

  @Post('batch')
  createBatch(@Body() body: unknown): ShipmentDetail[] {
    if (!Array.isArray(body) || body.length < 1 || body.length > 50) {
      throw new BadRequestException('Provide between 1 and 50 shipments.');
    }
    return this.shipments.createBatch(body.map((row) => parseCreateShipment(row, this.shipments.warehouseExists)));
  }

  @Get('warehouses')
  listWarehouses(): Warehouse[] {
    return this.shipments.listWarehouses();
  }

  @Get('places')
  searchPlaces(@Query('q') query: unknown) {
    if (typeof query !== 'string' || query.trim().length < 3 || query.trim().length > 120) {
      throw new BadRequestException('Enter a place name between 3 and 120 characters.');
    }
    return searchPublicPlaces(query.trim());
  }

  @Get('places/reverse')
  reversePlace(@Query('lat') lat: unknown, @Query('lng') lng: unknown) {
    if (typeof lat !== 'string' || !lat.trim() || typeof lng !== 'string' || !lng.trim()) {
      throw new BadRequestException('Enter a valid latitude and longitude.');
    }
    const latitude = Number(lat);
    const longitude = Number(lng);
    parseCoordinates(latitude, longitude);
    return resolvePublicPlace(latitude, longitude);
  }

  @Post('warehouses')
  createWarehouse(@Body() body: unknown): Warehouse {
    const payload = readShipmentPayload(body);
    const label = typeof payload.label === 'string' ? payload.label.trim() : '';
    if (!label || label.length > 80) {
      throw new BadRequestException('Enter a warehouse name of up to 80 characters.');
    }
    return this.shipments.createWarehouse(label, parseWarehouseLocation(payload.location),
      ...parseCoordinates(payload.latitude, payload.longitude));
  }

  @Patch('warehouses/:id')
  updateWarehouseLocation(@Param('id') id: string, @Body() body: unknown): Warehouse {
    const payload = readShipmentPayload(body);
    return this.shipments.updateWarehouseLocation(id, parseWarehouseLocation(payload.location),
      ...parseCoordinates(payload.latitude, payload.longitude));
  }

  @Get()
  list(
    @Query('q') query: unknown,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('pageSize', new DefaultValuePipe(10), ParseIntPipe) pageSize: number,
    @Query('status', new ParseEnumPipe(shipmentStatuses, { optional: true }))
    status?: ShipmentStatus,
    @Query('archived') archived?: unknown,
    @Query('warehouseId') warehouseId?: unknown,
    @Query('deliveryFrom') deliveryFrom?: unknown,
    @Query('deliveryTo') deliveryTo?: unknown,
    @Query('overdue') overdue?: unknown,
    @Query('dueToday') dueToday?: unknown,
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
    const from = parseDeliveryDay(deliveryFrom, 'deliveryFrom');
    const to = parseDeliveryDay(deliveryTo, 'deliveryTo');
    if (from && to && from > to) {
      throw new BadRequestException('deliveryFrom must be on or before deliveryTo.');
    }

    return this.shipments.list({
      status, query, page, pageSize,
      archived: parseOptionalFlag(archived, 'archived'),
      warehouseId: warehouseId === undefined ? undefined : parseWarehouse(warehouseId, this.shipments.warehouseExists),
      deliveryFrom: from,
      deliveryTo: to,
      overdue: parseOptionalFlag(overdue, 'overdue'),
      dueToday: parseOptionalFlag(dueToday, 'dueToday'),
    });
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
    @Body('version') version: unknown,
  ): ShipmentDetail {
    return this.shipments.updateStatus(id, status, parseVersion(version));
  }

  @Patch(':id/archive')
  setArchived(@Param('id') id: string, @Body() body: unknown): ShipmentDetail {
    const { archived, version } = readShipmentPayload(body);
    if (typeof archived !== 'boolean') {
      throw new BadRequestException('Provide an archived boolean.');
    }
    return this.shipments.setArchived(id, archived, parseVersion(version));
  }

  @Patch(':id')
  updateDetails(@Param('id') id: string, @Body() body: unknown): ShipmentDetail {
    const { version, ...changes } = readShipmentPayload(body);
    return this.shipments.updateDetails(id, parseDetailsPatch(changes, this.shipments.warehouseExists), parseVersion(version));
  }
}
