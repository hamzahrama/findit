import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { DashboardService } from './dashboard.service.js';

@ApiTags('Dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('dashboard')
export class DashboardController {
    constructor(private readonly dashboard: DashboardService) {}

    @Get('me')
    @ApiOperation({ summary: 'Get dashboard data for the current user' })
    findForCurrentUser(@Req() request: AuthenticatedRequest) {
        return this.dashboard.findForUser(request.user.sub);
    }
}
