import 'dotenv/config';

import { NestFactory } from '@nestjs/core';
import {
  DocumentBuilder,
  SwaggerModule,
} from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import cookieParser from 'cookie-parser';
import { ValidationPipe } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { getAllowedOrigins, validateProductionEnvironment } from './security-config.js';
import { correlationIdMiddleware } from './observability/correlation-id.middleware.js';
import { ObservabilityInterceptor } from './observability/observability.interceptor.js';

async function bootstrap() {
  console.info('[BOOT-DIAG] Environment validation started');
  validateProductionEnvironment();
  console.info('[BOOT-DIAG] Environment validation completed');

  console.info('[BOOT-DIAG] NestFactory.create started');
  const app = await NestFactory.create(AppModule);
  console.info('[BOOT-DIAG] NestFactory.create completed');
  const isProduction = process.env.NODE_ENV === 'production';
  const allowedOrigins = getAllowedOrigins();

  app.enableCors({
    origin: (origin: string | undefined, callback: (error: Error | null, allow?: boolean) => void) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
  });

  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    const forwardedProtocol = _request.headers['x-forwarded-proto'];
    const isHttps = _request.secure || forwardedProtocol === 'https';
    if (isProduction && isHttps) {
      response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(cookieParser());
  app.use(correlationIdMiddleware);
  app.useGlobalInterceptors(app.get(ObservabilityInterceptor));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.setGlobalPrefix('api/v1');

  const swaggerConfig = new DocumentBuilder()
    .setTitle('FindIt API')
    .setDescription('REST API for FindIt - Informasi Barang Hilang')
    .setVersion('1.0.0')
    .build();

  if (!isProduction || process.env.ENABLE_SWAGGER === 'true') {
    const swaggerDocument = SwaggerModule.createDocument(
      app,
      swaggerConfig,
    );
    SwaggerModule.setup('api/v1/docs', app, swaggerDocument);
  }

  app.enableShutdownHooks();

  const port = Number(process.env.PORT) || 3001;

  console.info('[BOOT-DIAG] app.listen started');
  await app.listen(port);
  console.info('[BOOT-DIAG] app.listen completed');

  console.log(`FindIt API running on port ${port}`);
  console.log(`Swagger: http://localhost:${port}/api/v1/docs`);
}

await bootstrap();