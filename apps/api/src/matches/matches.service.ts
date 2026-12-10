import { Injectable, NotFoundException } from '@nestjs/common';
import {
  MatchStatus,
  ReportModerationStatus,
  ReportStatus,
  ReportType,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { scoreReportMatch } from './matching-score.js';

const MINIMUM_MATCH_SCORE = 35;
const MAX_MATCHES = 10;

@Injectable()
export class MatchesService {
  constructor(private readonly prisma: PrismaService) {}

  async findCandidates(reportId: string) {
    const source = await this.prisma.report.findFirst({
      where: {
        id: reportId,
        status: ReportStatus.ACTIVE,
        moderationStatus: ReportModerationStatus.APPROVED,
        deletedAt: null,
      },
      select: {
        id: true,
        type: true,
        title: true,
        description: true,
        category: true,
        location: true,
        eventDate: true,
      },
    });

    if (!source) {
      throw new NotFoundException('Report not found');
    }

    const oppositeType =
      source.type === ReportType.LOST ? ReportType.FOUND : ReportType.LOST;
    const candidates = await this.prisma.report.findMany({
      where: {
        id: { not: source.id },
        type: oppositeType,
        status: ReportStatus.ACTIVE,
        moderationStatus: ReportModerationStatus.APPROVED,
        deletedAt: null,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        type: true,
        title: true,
        description: true,
        category: true,
        location: true,
        eventDate: true,
        createdAt: true,
        user: { select: { id: true, name: true } },
        images: {
          orderBy: { sortOrder: 'asc' },
          take: 1,
          select: { id: true, imageUrl: true, sortOrder: true },
        },
      },
    });

    const matches = candidates
      .map((candidate) => ({
        candidate,
        score: scoreReportMatch(source, candidate),
      }))
      .filter((match) => match.score >= MINIMUM_MATCH_SCORE)
      .sort(
        (left, right) =>
          right.score - left.score ||
          right.candidate.createdAt.getTime() -
            left.candidate.createdAt.getTime(),
      )
      .slice(0, MAX_MATCHES);

    if (matches.length > 0) {
      await this.prisma.$transaction(async (transaction) => {
        for (const { candidate, score } of matches) {
          const lostReportId =
            source.type === ReportType.LOST ? source.id : candidate.id;
          const foundReportId =
            source.type === ReportType.FOUND ? source.id : candidate.id;

          await transaction.match.upsert({
            where: {
              lostReportId_foundReportId: {
                lostReportId,
                foundReportId,
              },
            },
            create: {
              lostReportId,
              foundReportId,
              score,
              status: MatchStatus.SUGGESTED,
            },
            update: { score },
          });
        }
      });
    }

    return {
      items: matches.map(({ candidate, score }) => ({
        ...candidate,
        score,
      })),
    };
  }
}
