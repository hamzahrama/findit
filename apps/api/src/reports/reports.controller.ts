import {
    Body,
    Controller,
    Get,
    Param,
    ParseUUIDPipe,
    Post,
    Req,
    UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { CreateReportDto } from './dto/create-report.dto.js';
import { ReportsService } from './reports.service.js';

@ApiTags('Reports')
@Controller('reports')
export class ReportsController {
    constructor(private readonly reportsService: ReportsService) { }

    @Post()
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Create a lost or found report' })
    create(
        @Req() request: AuthenticatedRequest,
        @Body() dto: CreateReportDto,
    ) {
        return this.reportsService.create(request.user.sub, dto);
    }

    @Get()
    @ApiOperation({ summary: 'List all reports' })
    findAll() {
        return this.reportsService.findAll();
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get report detail by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.reportsService.findOne(id);
    }
}
