import {
    Body,
    Controller,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    Param,
    Patch,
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
import { UpdateReportDto } from './dto/update-report.dto.js';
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

    @Get('my')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'List reports owned by the authenticated user' })
    findMine(
        @Req() request: AuthenticatedRequest,
        @Query() query: ListReportsDto,
    ) {
        return this.reportsService.findMine(request.user.sub, query);
    }

    @Get('my/:id')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Get an owned report by ID' })
    findMineById(
        @Req() request: AuthenticatedRequest,
        @Param('id', ParseUUIDPipe) id: string,
    ) {
        return this.reportsService.findMineById(request.user.sub, id);
    }

    @Patch('my/:id')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Update an owned report' })
    updateMine(
        @Req() request: AuthenticatedRequest,
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: UpdateReportDto,
    ) {
        return this.reportsService.updateMine(request.user.sub, id, dto);
    }

    @Patch('my/:id/close')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Close an owned report' })
    closeMine(
        @Req() request: AuthenticatedRequest,
        @Param('id', ParseUUIDPipe) id: string,
    ) {
        return this.reportsService.closeMine(request.user.sub, id);
    }

    @Delete('my/:id')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Soft-delete an owned report' })
    deleteMine(
        @Req() request: AuthenticatedRequest,
        @Param('id', ParseUUIDPipe) id: string,
    ) {
        return this.reportsService.deleteMine(request.user.sub, id);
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
