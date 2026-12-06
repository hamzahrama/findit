import {
    Body,
    Controller,
    Param,
    ParseUUIDPipe,
    Post,
    Req,
    UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { CreateClaimDto } from './dto/create-claim.dto.js';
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
}
