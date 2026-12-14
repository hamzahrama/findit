import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import {
    AuditAction,
    AuditEntityType,
} from '../generated/prisma/client.js';
import { recordAuditLog } from '../audit-log/audit-log.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { ReportModerationStatus } from '../generated/prisma/client.js';
import { CreateReportDto, ReportType } from './dto/create-report.dto.js';
import { ListReportsDto, ReportStatusFilter } from './dto/list-reports.dto.js';
import { UpdateReportDto } from './dto/update-report.dto.js';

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

function validateCoordinatePair(
    latitude: number | null | undefined,
    longitude: number | null | undefined,
) {
    const hasLatitude = latitude !== undefined;
    const hasLongitude = longitude !== undefined;

    if (hasLatitude !== hasLongitude) {
        throw new BadRequestException(
            'Latitude and longitude must be provided together',
        );
    }

    if (
        (!hasLatitude && !hasLongitude) ||
        (latitude === null && longitude === null)
    ) {
        return;
    }

    if (
        latitude === null ||
        latitude === undefined ||
        longitude === null ||
        longitude === undefined ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
    ) {
        throw new BadRequestException('Coordinates are invalid');
    }
}

function buildReportWhere(query: ListReportsDto, userId?: string) {
    const search = query.q?.trim();
    const category = query.category?.trim();
    const location = query.location?.trim();

    if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) {
        throw new BadRequestException('dateFrom must not be after dateTo');
    }

    const eventDate: { gte?: Date; lt?: Date } = {};
    if (query.dateFrom) {
        eventDate.gte = new Date(`${query.dateFrom}T00:00:00.000Z`);
    }
    if (query.dateTo) {
        eventDate.lt = new Date(`${query.dateTo}T00:00:00.000Z`);
        eventDate.lt.setUTCDate(eventDate.lt.getUTCDate() + 1);
    }

    return {
        deletedAt: null,
        ...(userId ? { userId } : {}),
        ...(query.status
            ? { status: query.status }
            : !userId
              ? { status: ReportStatusFilter.ACTIVE }
              : {}),
        ...(!userId
            ? { moderationStatus: ReportModerationStatus.APPROVED }
            : {}),
        ...(query.type ? { type: query.type } : {}),
        ...(category
            ? { category: { equals: category, mode: 'insensitive' as const } }
            : {}),
        ...(location
            ? { location: { contains: location, mode: 'insensitive' as const } }
            : {}),
        ...(query.dateFrom || query.dateTo ? { eventDate } : {}),
        ...(search
            ? {
                  OR: [
                      {
                          title: {
                              contains: search,
                              mode: 'insensitive' as const,
                          },
                      },
                      {
                          description: {
                              contains: search,
                              mode: 'insensitive' as const,
                          },
                      },
                      {
                          location: {
                              contains: search,
                              mode: 'insensitive' as const,
                          },
                      },
                  ],
              }
            : {}),
    };
}

@Injectable()
export class ReportsService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly storageService: StorageService,
    ) {}

    async create(userId: string, dto: CreateReportDto) {
        validateCoordinatePair(dto.latitude, dto.longitude);

        if (dto.images && dto.images.length > 0) {
            for (const img of dto.images) {
                if (!img.storagePath) {
                    throw new BadRequestException(
                        'storagePath is required for report images',
                    );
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
                ...(dto.latitude != null && dto.longitude != null
                    ? {
                          latitude: dto.latitude,
                          longitude: dto.longitude,
                      }
                    : {}),
                eventDate: new Date(dto.eventDate),
                moderationStatus: 'PENDING',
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
            omit: { deletedAt: true },
        });
    }

    async findAll(query: ListReportsDto = {}) {
        return this.findReports(buildReportWhere(query), query, true);
    }

    async findMine(userId: string, query: ListReportsDto = {}) {
        return this.findReports(buildReportWhere(query, userId), query);
    }

    private async findReports(
        where: ReturnType<typeof buildReportWhere>,
        query: ListReportsDto,
        publicOnly = false,
    ) {
        const page = query.page ?? 1;
        const limit = query.limit ?? 9;
        const skip = (page - 1) * limit;

        const [items, total] = await Promise.all([
            this.prisma.report.findMany({
                where,
                orderBy: {
                    createdAt: 'desc',
                },
                skip,
                take: limit,
                include: REPORT_INCLUDE,
                omit: {
                    deletedAt: true,
                    ...(publicOnly
                        ? {
                              moderationReason: true,
                              moderatedById: true,
                              moderatedAt: true,
                              latitude: true,
                              longitude: true,
                          }
                        : {}),
                },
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

    async findMineById(userId: string, id: string) {
        const report = await this.prisma.report.findFirst({
            where: { id, userId, deletedAt: null },
            include: REPORT_INCLUDE,
            omit: { deletedAt: true },
        });

        if (!report) {
            throw new NotFoundException('Report not found');
        }

        return report;
    }

    async findOne(id: string) {
        const report = await this.prisma.report.findUnique({
            where: {
                id,
                deletedAt: null,
                moderationStatus: 'APPROVED',
            },
            include: REPORT_INCLUDE,
            omit: {
                deletedAt: true,
                moderationReason: true,
                moderatedById: true,
                moderatedAt: true,
                latitude: true,
                longitude: true,
            },
        });

        if (!report) {
            throw new NotFoundException('Report not found');
        }

        return report;
    }

    async updateMine(userId: string, id: string, dto: UpdateReportDto) {
        const data: {
            type?: ReportType;
            title?: string;
            description?: string;
            category?: string;
            location?: string;
            latitude?: number | null;
            longitude?: number | null;
            eventDate?: Date;
            moderationStatus?: ReportModerationStatus;
            moderationReason?: string | null;
            moderatedAt?: Date | null;
            moderatedById?: string | null;
        } = {};

        const hasLatitude = dto.latitude !== undefined;
        const hasLongitude = dto.longitude !== undefined;
        validateCoordinatePair(dto.latitude, dto.longitude);
        if ((hasLatitude || hasLongitude) && dto.location === undefined) {
            throw new BadRequestException(
                'Location is required when coordinates are updated',
            );
        }

        if (dto.type !== undefined) data.type = dto.type;
        if (dto.title !== undefined) data.title = dto.title.trim();
        if (dto.description !== undefined) {
            data.description = dto.description.trim();
        }
        if (dto.category !== undefined) data.category = dto.category.trim();
        if (dto.location !== undefined) {
            data.location = dto.location.trim();
            if (!hasLatitude && !hasLongitude) {
                data.latitude = null;
                data.longitude = null;
            }
        }
        if (hasLatitude && hasLongitude) {
            data.latitude = dto.latitude;
            data.longitude = dto.longitude;
        }
        if (dto.eventDate !== undefined) {
            data.eventDate = new Date(dto.eventDate);
        }

        if (Object.keys(data).length === 0) {
            throw new BadRequestException(
                'At least one report field is required',
            );
        }

        if (data.title !== undefined && data.title.length < 3) {
            throw new BadRequestException('Title must not be blank');
        }
        if (data.description !== undefined && data.description.length < 10) {
            throw new BadRequestException('Description must not be blank');
        }
        if (data.category !== undefined && data.category.length < 2) {
            throw new BadRequestException('Category must not be blank');
        }
        if (data.location !== undefined && data.location.length < 2) {
            throw new BadRequestException('Location must not be blank');
        }

        data.moderationStatus = ReportModerationStatus.PENDING;
        data.moderationReason = null;
        data.moderatedAt = null;
        data.moderatedById = null;

        await this.prisma.$transaction(async (transaction) => {
            const current = await transaction.report.findFirst({
                where: { id, userId, deletedAt: null },
                select: { updatedAt: true, moderationStatus: true },
            });

            if (!current) {
                throw new NotFoundException('Report not found');
            }

            const result = await transaction.report.updateMany({
                where: {
                    id,
                    userId,
                    deletedAt: null,
                    updatedAt: current.updatedAt,
                },
                data,
            });

            if (result.count !== 1) {
                throw new ConflictException(
                    'Report changed while it was being edited',
                );
            }

            await recordAuditLog(transaction, {
                actorId: userId,
                action: AuditAction.REPORT_UPDATED,
                entityType: AuditEntityType.REPORT,
                entityId: id,
                details: {
                    moderationStatusBefore: current.moderationStatus,
                    moderationStatusAfter: ReportModerationStatus.PENDING,
                },
            });
        });

        return this.findMineById(userId, id);
    }

    async closeMine(userId: string, id: string) {
        await this.prisma.$transaction(async (transaction) => {
            const current = await transaction.report.findFirst({
                where: { id, userId, deletedAt: null },
                select: { status: true, updatedAt: true },
            });

            if (!current) {
                throw new NotFoundException('Report not found');
            }
            if (current.status === 'CLOSED') return;

            const result = await transaction.report.updateMany({
                where: {
                    id,
                    userId,
                    deletedAt: null,
                    status: current.status,
                    updatedAt: current.updatedAt,
                },
                data: { status: 'CLOSED' },
            });

            if (result.count !== 1) {
                throw new ConflictException(
                    'Report status changed before it could be closed',
                );
            }

            await recordAuditLog(transaction, {
                actorId: userId,
                action: AuditAction.REPORT_STATUS_CHANGED,
                entityType: AuditEntityType.REPORT,
                entityId: id,
                details: {
                    from: current.status,
                    to: 'CLOSED',
                    source: 'OWNER_CLOSED',
                },
            });
        });

        return this.findMineById(userId, id);
    }

    async deleteMine(userId: string, id: string) {
        const deletedAt = new Date();
        await this.prisma.$transaction(async (transaction) => {
            const current = await transaction.report.findFirst({
                where: { id, userId, deletedAt: null },
                select: { status: true, updatedAt: true },
            });

            if (!current) {
                throw new NotFoundException('Report not found');
            }

            const result = await transaction.report.updateMany({
                where: {
                    id,
                    userId,
                    deletedAt: null,
                    updatedAt: current.updatedAt,
                },
                data: { deletedAt },
            });

            if (result.count !== 1) {
                throw new ConflictException(
                    'Report changed before it could be deleted',
                );
            }

            await recordAuditLog(transaction, {
                actorId: userId,
                action: AuditAction.REPORT_SOFT_DELETED,
                entityType: AuditEntityType.REPORT,
                entityId: id,
                details: { status: current.status },
            });
        });

        return { id, deletedAt };
    }
}
