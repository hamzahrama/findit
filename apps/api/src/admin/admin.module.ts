import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AdminGuard } from '../auth/admin.guard.js';
import { AdminController } from './admin.controller.js';
import { AdminReportsService } from './admin-reports.service.js';

@Module({
    imports: [AuthModule],
    controllers: [AdminController],
    providers: [AdminGuard, AdminReportsService],
})
export class AdminModule {}
