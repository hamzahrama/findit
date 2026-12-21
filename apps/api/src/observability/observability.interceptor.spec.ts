import { describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import { ObservabilityInterceptor } from './observability.interceptor.js';

describe('ObservabilityInterceptor', () => {
  it('passes WebSocket contexts without reading HTTP request state', () => {
    const next = { handle: vi.fn(() => of('ok')) };
    const context = {
      getType: () => 'ws',
      switchToHttp: () => {
        throw new Error('HTTP context must not be accessed');
      },
    };
    const interceptor = new ObservabilityInterceptor({} as never);

    const result = interceptor.intercept(context as never, next);

    expect(result).toBe(next.handle.mock.results[0]?.value);
    expect(next.handle).toHaveBeenCalledOnce();
  });
});
