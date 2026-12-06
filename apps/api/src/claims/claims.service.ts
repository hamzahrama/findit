import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateClaimDto } from './dto/create-claim.dto.js';

function isPrismaUniqueConstraintError(
    error: unknown,
): error is { code: 'P2002' } {
    return (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002'
    );
}

@Injectable()
export class ClaimsService {
    constructor(private readonly prisma: PrismaService) {}

    async create(claimantId: string, reportId: string, dto: CreateClaimDto) {
        const description = dto.description.trim();
        if (description.length < 10) {
            throw new BadRequestException(
                'Claim description must contain at least 10 non-whitespace characters',
            );
        }

        try {
            return await this.prisma.$transaction(async (transaction) => {
                const [report] = await transaction.$queryRaw<
                    {
                        id: string;
                        userId: string;
                        type: string;
                        status: string;
                    }[]
                >`
                    SELECT "id", "userId", "type", "status"
                    FROM "reports"
                    WHERE "id" = ${reportId}::uuid
                      AND "deletedAt" IS NULL
                    FOR UPDATE
                `;

                if (!report) {
                    throw new NotFoundException('Report not found');
                }

                if (report.userId === claimantId) {
                    throw new BadRequestException(
                        'You cannot claim your own report',
                    );
                }

                if (report.type !== 'FOUND') {
                    throw new BadRequestException(
                        'Claims can only be submitted for found-item reports',
                    );
                }

                if (report.status !== 'ACTIVE') {
                    throw new BadRequestException(
                        'Claims can only be submitted for active reports',
                    );
                }

                const existingClaim = await transaction.claim.findUnique({
                    where: {
                        reportId_claimantId: {
                            reportId,
                            claimantId,
                        },
                    },
                    select: { id: true },
                });

                if (existingClaim) {
                    throw new ConflictException(
                        'You have already submitted a claim for this report',
                    );
                }

                return transaction.claim.create({
                    data: {
                        reportId,
                        claimantId,
                        description,
                    },
                    include: {
                        claimant: {
                            select: {
                                id: true,
                                name: true,
                            },
                        },
                        report: {
                            select: {
                                id: true,
                                title: true,
                                type: true,
                                status: true,
                            },
                        },
                    },
                });
            });
        } catch (error) {
            if (isPrismaUniqueConstraintError(error)) {
                throw new ConflictException(
                    'You have already submitted a claim for this report',
                );
            }

            throw error;
        }
    }
}
