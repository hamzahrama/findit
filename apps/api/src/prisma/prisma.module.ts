import { Global, Module } from '@nestjs/common';
import dns from 'node:dns/promises';
import pg from 'pg';
import { PrismaService } from './prisma.service.js';

@Global()
@Module({
  providers: [
    {
      provide: PrismaService,
      useFactory: async () => {
        const connectionString = process.env.DATABASE_URL;

        if (!connectionString) {
          throw new Error('DATABASE_URL is not configured');
        }

        const url = new URL(connectionString);
        const hostname = url.hostname;

        console.info('[DB-DIAG] DNS lookup started');
        const dnsStartedAt = Date.now();

        try {
          const { address } = await dns.lookup(hostname, {
            family: 4,
          });

          console.info('[DB-DIAG] DNS lookup completed', {
            durationMs: Date.now() - dnsStartedAt,
          });

          const pool = new pg.Pool({
            host: address,
            port: Number(url.port || 5432),
            database: decodeURIComponent(url.pathname.slice(1)),
            user: decodeURIComponent(url.username),
            password: decodeURIComponent(url.password),
            ssl: hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1'
              ? false
              : {
                  rejectUnauthorized: true,
                  servername: hostname,
                },
            max: 5,
            connectionTimeoutMillis: 15000,
          });

          return new PrismaService(pool);
        } catch (error) {
          const diagnosticError = error as {
            name?: string;
            code?: string;
            syscall?: string;
          };

          console.error('[DB-DIAG] DNS or pool initialization failed', {
            durationMs: Date.now() - dnsStartedAt,
            name: diagnosticError?.name,
            code: diagnosticError?.code,
            syscall: diagnosticError?.syscall,
          });

          throw error;
        }
      },
    },
  ],
  exports: [PrismaService],
})
export class PrismaModule {}
