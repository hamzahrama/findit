import 'dotenv/config';

import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import cookieParser from 'cookie-parser';
import { ValidationPipe } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { getAllowedOrigins, validateProductionEnvironment } from './security-config.js';
import { correlationIdMiddleware } from './observability/correlation-id.middleware.js';
import { ObservabilityInterceptor } from './observability/observability.interceptor.js';

let appPromise: Promise<Awaited<ReturnType<typeof createApp>>> | undefined;

async function createApp() {
  validateProductionEnvironment();
  const app = await NestFactory.create(AppModule);
  const isProduction = process.env.NODE_ENV === 'production';
  const allowedOrigins = getAllowedOrigins();

  app.enableCors({
    origin: (origin: string | undefined, callback: (error: Error | null, allow?: boolean) => void) => {
      callback(!origin || allowedOrigins.includes(origin) ? null : new Error('Origin not allowed by CORS'), !origin || allowedOrigins.includes(origin));
    },
    credentials: true,
  });
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (isProduction && (_request.secure || _request.headers['x-forwarded-proto'] === 'https')) response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });
  app.use(cookieParser());
  app.use(correlationIdMiddleware);
  app.useGlobalInterceptors(app.get(ObservabilityInterceptor));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.setGlobalPrefix('api/v1');

  const swaggerConfig = new DocumentBuilder().setTitle('FindIt API').setDescription('REST API for FindIt - Informasi Barang Hilang').setVersion('1.0.0').build();
  if (!isProduction || process.env.ENABLE_SWAGGER === 'true') SwaggerModule.setup('api/v1/docs', app, SwaggerModule.createDocument(app, swaggerConfig));
  app.enableShutdownHooks();
  await app.init();
  return app;
}

export default async function handler(request: Request, response: Response) {
  appPromise ??= createApp();
  const app = await appPromise;
  return app.getHttpAdapter().getInstance()(request, response);
}

if (process.env.VERCEL !== '1') {
  const app = await createApp();
  const port = Number(process.env.PORT) || 3001;
  await app.listen(port);
  console.log(`FindIt API running on port ${port}`);
}
