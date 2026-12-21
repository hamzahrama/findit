import { Global, Module } from '@nestjs/common';
import { ObservabilityInterceptor } from './observability.interceptor.js';
import { ObservabilityService } from './observability.service.js';

@Global()
@Module({
    providers: [ObservabilityService, ObservabilityInterceptor],
    exports: [ObservabilityService, ObservabilityInterceptor],
})
export class ObservabilityModule {}
