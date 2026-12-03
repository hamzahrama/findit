import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { CreateReportDto } from './dto/create-report.dto.js';
import { ListReportsDto } from './dto/list-reports.dto.js';

const REPORT_INCLUDE = {
    user: {
        select: {
            id: true,
            name: true,
        },
    },
    images: {
        orderBy: {
            sortOrder: 'asc' as const,
        },
    },
};

@Injectable()
export class ReportsService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly storageService: StorageService,
    ) { }

    async create(userId: string, dto: CreateReportDto) {
        if (dto.images && dto.images.length > 0) {
            for (const img of dto.images) {
                if (!img.storagePath) {
                    throw new BadRequestException('storagePath is required for report images');
                }
                await this.storageService.verifyUploadedReportImage(
                    userId,
                    img.storagePath,
                    img.imageUrl,
                );
            }
        }

        return this.prisma.report.create({
            data: {
                userId,
                type: dto.type,
                title: dto.title.trim(),
                description: dto.description.trim(),
                category: dto.category.trim(),
                location: dto.location.trim(),
                eventDate: new Date(dto.eventDate),
                ...(dto.images && dto.images.length > 0
                    ? {
                        images: {
                            create: dto.images.map((img, index) => ({
                                imageUrl: img.imageUrl,
                                storagePath: img.storagePath ?? null,
                                sortOrder: index,
                            })),
                        },
                    }
                    : {}),
            },
            include: REPORT_INCLUDE,
        });
    }

    async findAll(query: ListReportsDto = {}) {
        const page = query.page ?? 1;
        const limit = query.limit ?? 9;
        const skip = (page - 1) * limit;
        const search = query.q?.trim();
        const category = query.category?.trim();

        const where = {
            ...(query.type ? { type: query.type } : {}),
            ...(category ? { category: { equals: category, mode: 'insensitive' as const } } : {}),
            ...(search
                ? {
                    OR: [
                        { title: { contains: search, mode: 'insensitive' as const } },
                        { description: { contains: search, mode: 'insensitive' as const } },
                        { location: { contains: search, mode: 'insensitive' as const } },
                    ],
                }
                : {}),
        };

        const [items, total] = await Promise.all([
            this.prisma.report.findMany({
                where,
                orderBy: {
                    createdAt: 'desc',
                },
                skip,
                take: limit,
                include: REPORT_INCLUDE,
            }),
            this.prisma.report.count({ where }),
        ]);

        return {
            items,
            meta: {
                total,
                page,
                limit,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
        };
    }

    async findOne(id: string) {
        const report = await this.prisma.report.findUnique({
            where: { id },
            include: REPORT_INCLUDE,
        });

        if (!report) {
            throw new NotFoundException('Report not found');
        }

        return report;
    }
}
