import {
    Body,
    Controller,
    Get,
    Param,
    ParseUUIDPipe,
    Patch,
    Query,
    Req,
    UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { ListAuditLogsDto } from '../audit-log/dto/list-audit-logs.dto.js';
import type { AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { AdminGuard } from '../auth/admin.guard.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { AdminReportsService } from './admin-reports.service.js';
import { ListModerationReportsDto } from './dto/list-moderation-reports.dto.js';
import { RejectReportModerationDto } from './dto/reject-report-moderation.dto.js';

@ApiTags('Admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AdminGuard)
@Controller('admin')
export class AdminController {
    constructor(
        private readonly adminReports: AdminReportsService,
        private readonly auditLogs: AuditLogService,
    ) {}

    @Get('audit-logs')
    @ApiOperation({ summary: 'List audit history for administrators' })
    findAuditLogs(@Query() query: ListAuditLogsDto) {
        return this.auditLogs.findAll(query);
    }

    @Get('reports')
    @ApiOperation({ summary: 'List reports for moderation' })
    findReports(@Query() query: ListModerationReportsDto) {
        return this.adminReports.findAll(query);
    }

    @Get('reports/:reportId')
    @ApiOperation({ summary: 'Get report details for moderation' })
    findReport(@Param('reportId', ParseUUIDPipe) reportId: string) {
        return this.adminReports.findOne(reportId);
    }

    @Patch('reports/:reportId/approve')
    @ApiOperation({ summary: 'Approve a pending report' })
    approveReport(
        @Req() request: AuthenticatedRequest,
        @Param('reportId', ParseUUIDPipe) reportId: string,
    ) {
        return this.adminReports.approve(request.user.sub, reportId);
    }

    @Patch('reports/:reportId/reject')
    @ApiOperation({ summary: 'Reject a pending report with a reason' })
    rejectReport(
        @Req() request: AuthenticatedRequest,
        @Param('reportId', ParseUUIDPipe) reportId: string,
        @Body() dto: RejectReportModerationDto,
    ) {
        return this.adminReports.reject(request.user.sub, reportId, dto);
    }
}
