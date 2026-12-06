import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { ClaimsController } from './claims.controller.js';
import { ClaimsService } from './claims.service.js';

describe('ClaimsController authentication', () => {
    let app: INestApplication<App>;

    beforeAll(async () => {
        const moduleFixture: TestingModule = await Test.createTestingModule({
            imports: [JwtModule.register({})],
            controllers: [ClaimsController],
            providers: [
                JwtAuthGuard,
                {
                    provide: ClaimsService,
                    useValue: {},
                },
            ],
        }).compile();

        app = moduleFixture.createNestApplication();
        await app.init();
    });

    afterAll(async () => {
        await app.close();
    });

    it('returns 401 when a claim endpoint is requested without authentication', async () => {
        await request(app.getHttpServer())
            .get('/claims/55555555-5555-4555-8555-555555555555')
            .expect(401);

        await request(app.getHttpServer())
            .get('/claims/report/44444444-4444-4444-8444-444444444444')
            .expect(401);
    });
});
