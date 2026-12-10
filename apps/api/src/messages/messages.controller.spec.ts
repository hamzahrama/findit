import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { MessagesController } from './messages.controller.js';
import { MessagesGateway } from './messages.gateway.js';
import { MessagesService } from './messages.service.js';

describe('MessagesController authentication', () => {
    let app: INestApplication<App>;

    beforeAll(async () => {
        const moduleFixture: TestingModule = await Test.createTestingModule({
            imports: [JwtModule.register({})],
            controllers: [MessagesController],
            providers: [
                JwtAuthGuard,
                {
                    provide: MessagesService,
                    useValue: {},
                },
                {
                    provide: MessagesGateway,
                    useValue: { publishMessage: vi.fn() },
                },
            ],
        }).compile();

        app = moduleFixture.createNestApplication();
        await app.init();
    });

    afterAll(async () => {
        await app.close();
    });

    it('requires authentication to list or send messages', async () => {
        const route = '/claims/44444444-4444-4444-8444-444444444444/messages';

        await request(app.getHttpServer()).get(route).expect(401);
        await request(app.getHttpServer())
            .post(route)
            .send({ content: 'A message.' })
            .expect(401);
    });
});
