import { Controller, Get, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../auth/admin.guard.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service.js';
import { ObservabilityService } from '../observability/observability.service.js';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly observability: ObservabilityService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Check API and database connection' })
  async check() {
    const startedAt = Date.now();

    console.info('[HEALTH-DIAG] Database query started');

    try {
      await this.prisma.$queryRaw`SELECT 1`;

      console.info('[HEALTH-DIAG] Database query completed', {
        durationMs: Date.now() - startedAt,
      });

      return {
        status: 'ok',
        database: 'connected',
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      const diagnosticError = error as {
        name?: string;
        code?: string;
      };

      console.error('[HEALTH-DIAG] Database query failed', {
        durationMs: Date.now() - startedAt,
        name: diagnosticError?.name,
        code: diagnosticError?.code,
      });

      throw error;
    }
  }

  @Get('ready')
  @ApiOperation({ summary: 'Check API readiness and database connection' })
  async ready() {
    await this.prisma.$queryRaw`SELECT 1`;
    return { status: 'ready', database: 'connected' };
  }

  @Get('metrics')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Get in-process request metrics' })
  metrics() {
    return this.observability.snapshot();
  }
}
