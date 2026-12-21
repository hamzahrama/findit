import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { HealthController } from './health/health.controller.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { ClaimsModule } from './claims/claims.module.js';
import { MessagesModule } from './messages/messages.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { HandoversModule } from './handovers/handovers.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { AdminModule } from './admin/admin.module.js';
import { MatchesModule } from './matches/matches.module.js';
import { LocationsModule } from './locations/locations.module.js';
import { ObservabilityModule } from './observability/observability.module.js';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    ReportsModule,
    ClaimsModule,
    MessagesModule,
    LocationsModule,
    NotificationsModule,
    HandoversModule,
    DashboardModule,
    AdminModule,
    MatchesModule,
    ObservabilityModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService],
})
export class AppModule { }