import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { HandoversController } from './handovers.controller.js';
import { HandoversService } from './handovers.service.js';

@Module({
    imports: [AuthModule, NotificationsModule],
    controllers: [HandoversController],
    providers: [HandoversService],
})
export class HandoversModule {}
