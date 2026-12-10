import {
    Controller,
    Get,
    Param,
    ParseUUIDPipe,
    Patch,
    Req,
    UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { HandoversService } from './handovers.service.js';

@ApiTags('Handovers')
@Controller('claims/:claimId/handover')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class HandoversController {
    constructor(private readonly handoversService: HandoversService) {}

    @Get()
    @ApiOperation({ summary: 'Get handover status for an accessible claim' })
    findForClaim(
        @Req() request: AuthenticatedRequest,
        @Param('claimId', ParseUUIDPipe) claimId: string,
    ) {
        return this.handoversService.findForClaim(request.user.sub, claimId);
    }

    @Patch('owner-confirmation')
    @ApiOperation({ summary: 'Confirm handover as the report owner' })
    confirmAsOwner(
        @Req() request: AuthenticatedRequest,
        @Param('claimId', ParseUUIDPipe) claimId: string,
    ) {
        return this.handoversService.confirmAsOwner(
            request.user.sub,
            claimId,
        );
    }

    @Patch('claimant-confirmation')
    @ApiOperation({ summary: 'Confirm receipt as the claimant' })
    confirmAsClaimant(
        @Req() request: AuthenticatedRequest,
        @Param('claimId', ParseUUIDPipe) claimId: string,
    ) {
        return this.handoversService.confirmAsClaimant(
            request.user.sub,
            claimId,
        );
    }
}
