import { describe, expect, it, vi } from 'vitest';
import { HealthController } from './health.controller.js';
import { AdminGuard } from '../auth/admin.guard.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';

function controller() {
  return new HealthController(
    { $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]) } as never,
    { snapshot: vi.fn().mockReturnValue({ uptimeSeconds: 1, requests: {} }) } as never,
  );
}

describe('HealthController', () => {
  it('protects metrics with JWT and admin guards', () => {
    const guards = Reflect.getMetadata('__guards__', HealthController.prototype.metrics);
    expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard, AdminGuard]));
  });

  it('returns readiness without internal database details', async () => {
    const health = controller();
    await expect(health.ready()).resolves.toEqual({
      status: 'ready',
      database: 'connected',
    });
  });
});
