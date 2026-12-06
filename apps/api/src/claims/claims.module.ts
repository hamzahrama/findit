import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ClaimsController } from './claims.controller.js';
import { ClaimsService } from './claims.service.js';

@Module({
    imports: [AuthModule],
    controllers: [ClaimsController],
    providers: [ClaimsService],
})
export class ClaimsModule {}
