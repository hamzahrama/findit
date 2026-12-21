import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const CORRELATION_ID = /^[A-Za-z0-9._-]{1,100}$/;

export function correlationIdMiddleware(
    request: Request,
    response: Response,
    next: NextFunction,
) {
    const supplied = request.header('x-correlation-id');
    const correlationId = supplied && CORRELATION_ID.test(supplied)
        ? supplied
        : randomUUID();

    request.headers['x-correlation-id'] = correlationId;
    response.setHeader('x-correlation-id', correlationId);
    response.locals.correlationId = correlationId;
    next();
}
