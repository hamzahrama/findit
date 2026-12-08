import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { HealthController } from './health/health.controller.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { ClaimsModule } from './claims/claims.module.js';
import { MessagesModule } from './messages/messages.module.js';

@Module({
  imports: [PrismaModule, AuthModule, ReportsModule, ClaimsModule, MessagesModule],
  controllers: [AppController, HealthController],
  providers: [AppService],
})
export class AppModule { }