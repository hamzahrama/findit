import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AdminGuard } from './admin.guard.js';

describe('AdminGuard', () => {
    const guard = new AdminGuard();

    function contextFor(role: string) {
        return {
            switchToHttp: () => ({
                getRequest: () => ({ user: { role } }),
            }),
        } as never;
    }

    it('allows the ADMIN role', () => {
        expect(guard.canActivate(contextFor('ADMIN'))).toBe(true);
    });

    it('denies regular users', () => {
        expect(() => guard.canActivate(contextFor('USER'))).toThrow(
            ForbiddenException,
        );
    });
});
