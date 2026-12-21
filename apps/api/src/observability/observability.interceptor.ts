import {
    CallHandler,
    ExecutionContext,
    Injectable,
    Logger,
    NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';
import { ObservabilityService } from './observability.service.js';

@Injectable()
export class ObservabilityInterceptor implements NestInterceptor {
    private readonly logger = new Logger(ObservabilityInterceptor.name);

    constructor(private readonly observability: ObservabilityService) {}

    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
        if (context.getType() !== 'http') {
            return next.handle();
        }

        const request = context.switchToHttp().getRequest<Request>();
        const response = context.switchToHttp().getResponse<Response>();
        const startedAt = performance.now();
        const correlationId = request.headers['x-correlation-id'];

        return next.handle().pipe(
            tap(() => {
                const route = request.route?.path ?? request.path;
                const durationMs = Math.round(performance.now() - startedAt);
                const details = this.observability.recordRequest(
                    request.method,
                    route,
                    response.statusCode,
                    durationMs,
                );
                this.logger.log(JSON.stringify({
                    event: 'http.request',
                    correlationId,
                    ...details,
                }));
            }),
        );
    }
}
