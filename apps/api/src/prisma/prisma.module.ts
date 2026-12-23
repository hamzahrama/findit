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

        // Resolve Neon hostname to IPv4.
        const { address } = await dns.lookup(hostname, {
          family: 4,
        });

        const pool = new pg.Pool({
          host: address,
          port: Number(url.port || 5432),
          database: decodeURIComponent(url.pathname.slice(1)),
          user: decodeURIComponent(url.username),
          password: decodeURIComponent(url.password),

          ssl: {
            rejectUnauthorized: true,
            servername: hostname,
          },

          max: 5,
          connectionTimeoutMillis: 15000,
        });

        return new PrismaService(pool);
      },
    },
  ],
  exports: [PrismaService],
})
export class PrismaModule {}
