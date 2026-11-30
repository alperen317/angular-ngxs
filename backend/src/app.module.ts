import { Module } from '@nestjs/common';

import { HealthController } from './health.controller';
import { ShipmentsModule } from './shipments/shipments.module';

@Module({ imports: [ShipmentsModule], controllers: [HealthController] })
export class AppModule {}
