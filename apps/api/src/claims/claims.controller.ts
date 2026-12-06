import {
    Body,
    Controller,
    Get,
    Param,
    Patch,
    ParseUUIDPipe,
    Post,
    Req,
    UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { CreateClaimDto } from './dto/create-claim.dto.js';
import { RejectClaimDto } from './dto/reject-claim.dto.js';
import { ClaimsService } from './claims.service.js';

@ApiTags('Claims')
@Controller('claims')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ClaimsController {
    constructor(private readonly claimsService: ClaimsService) {}

    @Post(':reportId')
    @ApiOperation({ summary: 'Submit a claim for a found-item report' })
    create(
        @Req() request: AuthenticatedRequest,
        @Param('reportId', ParseUUIDPipe) reportId: string,
        @Body() dto: CreateClaimDto,
    ) {
        return this.claimsService.create(
            request.user.sub,
            reportId,
            dto,
        );
    }

    @Get(':claimId')
    @ApiOperation({ summary: 'Get a claim accessible to its claimant or report owner' })
    findById(
        @Req() request: AuthenticatedRequest,
        @Param('claimId', ParseUUIDPipe) claimId: string,
    ) {
        return this.claimsService.findById(request.user.sub, claimId);
    }

    @Get('report/:reportId')
    @ApiOperation({ summary: 'List claims for a report owned by the authenticated user' })
    findForReport(
        @Req() request: AuthenticatedRequest,
        @Param('reportId', ParseUUIDPipe) reportId: string,
    ) {
        return this.claimsService.findForReport(request.user.sub, reportId);
    }

    @Patch(':claimId/approve')
    @ApiOperation({ summary: 'Approve a pending claim as the report owner' })
    approve(
        @Req() request: AuthenticatedRequest,
        @Param('claimId', ParseUUIDPipe) claimId: string,
    ) {
        return this.claimsService.approve(request.user.sub, claimId);
    }

    @Patch(':claimId/reject')
    @ApiOperation({ summary: 'Reject a pending claim as the report owner' })
    reject(
        @Req() request: AuthenticatedRequest,
        @Param('claimId', ParseUUIDPipe) claimId: string,
        @Body() dto: RejectClaimDto,
    ) {
        return this.claimsService.reject(
            request.user.sub,
            claimId,
            dto,
        );
    }
}
