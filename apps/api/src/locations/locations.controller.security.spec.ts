import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { LocationsController } from './locations.controller.js';
import { LocationsService } from './locations.service.js';

describe('LocationsController security', () => {
    const testSecret = 'test-access-secret-for-location-controller-tests';
    const userId = '11111111-1111-4111-8111-111111111111';
    const previousSecret = process.env.JWT_ACCESS_SECRET;
    const search = vi.fn().mockResolvedValue([]);
    const reverse = vi.fn().mockResolvedValue({
        address: 'Test address',
        latitude: 0,
        longitude: 0,
    });
    let app: INestApplication<App>;
    let jwt: JwtService;

    beforeAll(async () => {
        process.env.JWT_ACCESS_SECRET = testSecret;
        const moduleFixture: TestingModule = await Test.createTestingModule({
            imports: [JwtModule.register({})],
            controllers: [LocationsController],
            providers: [
                JwtAuthGuard,
                {
                    provide: LocationsService,
                    useValue: { search, reverse },
                },
            ],
        }).compile();

        app = moduleFixture.createNestApplication();
        app.useGlobalPipes(
            new ValidationPipe({
                whitelist: true,
                forbidNonWhitelisted: true,
                transform: true,
            }),
        );
        await app.init();
        jwt = app.get(JwtService);
    });

    afterAll(async () => {
        await app.close();
        if (previousSecret === undefined) {
            delete process.env.JWT_ACCESS_SECRET;
        } else {
            process.env.JWT_ACCESS_SECRET = previousSecret;
        }
    });

    async function accessToken() {
        return jwt.signAsync(
            {
                sub: userId,
                email: 'user@example.invalid',
                role: 'USER',
                typ: 'access',
            },
            {
                secret: testSecret,
                algorithm: 'HS256',
                expiresIn: '15m',
            },
        );
    }

    it('requires authentication and validates reverse coordinate input', async () => {
        await request(app.getHttpServer())
            .get('/locations/search?query=park')
            .expect(401);

        const token = await accessToken();
        await request(app.getHttpServer())
            .get('/locations/reverse?latitude=&longitude=0')
            .set('Authorization', `Bearer ${token}`)
            .expect(400);

        expect(reverse).not.toHaveBeenCalled();
    });

    it('allows an authenticated user to search locations', async () => {
        const token = await accessToken();

        await request(app.getHttpServer())
            .get('/locations/search?query=park')
            .set('Authorization', `Bearer ${token}`)
            .expect(200)
            .expect([]);

        expect(search).toHaveBeenCalledWith('park');
    });
});
