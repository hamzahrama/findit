import { Module } from '@nestjs/common';
import { AuditLogModule } from '../audit-log/audit-log.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AdminGuard } from '../auth/admin.guard.js';
import { AdminController } from './admin.controller.js';
import { AdminReportsService } from './admin-reports.service.js';

@Module({
    imports: [AuthModule, AuditLogModule],
    controllers: [AdminController],
    providers: [AdminGuard, AdminReportsService],
})
export class AdminModule {}
