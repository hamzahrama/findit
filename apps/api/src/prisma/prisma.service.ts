import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import pg from 'pg';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(pool: pg.Pool) {
    super({
      adapter: new PrismaPg(pool),
    });
  }

  async onModuleInit() {
    const startedAt = Date.now();

    console.info('[DB-DIAG] Prisma connect started');

    try {
      await this.$connect();

      console.info('[DB-DIAG] Prisma connect completed', {
        durationMs: Date.now() - startedAt,
      });
    } catch (error) {
      const diagnosticError = error as {
        name?: string;
        code?: string;
      };

      console.error('[DB-DIAG] Prisma connect failed', {
        durationMs: Date.now() - startedAt,
        name: diagnosticError?.name,
        code: diagnosticError?.code,
      });

      throw error;
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
