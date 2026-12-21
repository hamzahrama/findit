import { Injectable } from '@nestjs/common';

@Injectable()
export class ObservabilityService {
    private static readonly MAX_METRIC_KEYS = 1_000;
    private readonly requestCounts = new Map<string, number>();
    private readonly startedAt = Date.now();

    recordRequest(method: string, route: string, statusCode: number, durationMs: number) {
        const key = `${method} ${route} ${statusCode}`;
        if (!this.requestCounts.has(key) && this.requestCounts.size >= ObservabilityService.MAX_METRIC_KEYS) {
            const oldestKey = this.requestCounts.keys().next().value;
            if (oldestKey) this.requestCounts.delete(oldestKey);
        }
        this.requestCounts.set(key, (this.requestCounts.get(key) ?? 0) + 1);
        return { method, route, statusCode, durationMs };
    }

    snapshot() {
        return {
            uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
            requests: Object.fromEntries(this.requestCounts),
        };
    }
}
