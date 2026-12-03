import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateReportDto } from './dto/create-report.dto.js';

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
    constructor(private readonly prisma: PrismaService) { }

    async create(userId: string, dto: CreateReportDto) {
        return this.prisma.report.create({
            data: {
                userId,
                type: dto.type,
                title: dto.title.trim(),
                description: dto.description.trim(),
                category: dto.category.trim(),
                location: dto.location.trim(),
                eventDate: new Date(dto.eventDate),
            },
            include: REPORT_INCLUDE,
        });
    }

    async findAll() {
        return this.prisma.report.findMany({
            orderBy: {
                createdAt: 'desc',
            },
            include: REPORT_INCLUDE,
        });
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
