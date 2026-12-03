import {
    Body,
    Controller,
    Get,
    Param,
    ParseUUIDPipe,
    Post,
    Query,
    Req,
    UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { CreateReportDto } from './dto/create-report.dto.js';
import { CreateUploadUrlDto } from './dto/create-upload-url.dto.js';
import { ListReportsDto } from './dto/list-reports.dto.js';
import { ReportsService } from './reports.service.js';
import { StorageService } from '../storage/storage.service.js';

@ApiTags('Reports')
@Controller('reports')
export class ReportsController {
    constructor(
        private readonly reportsService: ReportsService,
        private readonly storageService: StorageService,
    ) { }

    @Post('upload-url')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Create signed upload URL for report image' })
    createUploadUrl(
        @Req() request: AuthenticatedRequest,
        @Body() dto: CreateUploadUrlDto,
    ) {
        return this.storageService.createSignedUploadUrl(
            request.user.sub,
            dto.fileName,
            dto.mimeType,
            dto.fileSize,
        );
    }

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
    @ApiOperation({ summary: 'List reports with search, filter, and pagination' })
    findAll(@Query() query: ListReportsDto) {
        return this.reportsService.findAll(query);
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get report detail by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.reportsService.findOne(id);
    }
}
