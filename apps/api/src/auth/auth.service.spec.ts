import { ConflictException, UnauthorizedException } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const familyId = '22222222-2222-4222-8222-222222222222';
  const previousAccessSecret = process.env.JWT_ACCESS_SECRET;
  const previousRefreshSecret = process.env.JWT_REFRESH_SECRET;

  let service: AuthService;
  let mockUserCreate: ReturnType<typeof vi.fn>;
  let mockUserFindUnique: ReturnType<typeof vi.fn>;
  let mockRefreshCreate: ReturnType<typeof vi.fn>;
  let mockRefreshFindUnique: ReturnType<typeof vi.fn>;
  let mockRefreshUpdateMany: ReturnType<typeof vi.fn>;
  let mockTransactionUpdateMany: ReturnType<typeof vi.fn>;
  let mockTransactionCreate: ReturnType<typeof vi.fn>;
  let mockTransaction: ReturnType<typeof vi.fn>;
  let mockSignAsync: ReturnType<typeof vi.fn>;
  let mockVerifyAsync: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-for-auth-unit-tests';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-for-auth-unit-tests';

    mockUserCreate = vi.fn();
    mockUserFindUnique = vi.fn();
    mockRefreshCreate = vi.fn().mockResolvedValue({});
    mockRefreshFindUnique = vi.fn();
    mockRefreshUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    mockTransactionUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    mockTransactionCreate = vi.fn().mockResolvedValue({});
    const transaction = {
      refreshToken: {
        updateMany: mockTransactionUpdateMany,
        create: mockTransactionCreate,
      },
    };
    mockTransaction = vi.fn(
      (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
    );
    mockSignAsync = vi.fn();
    mockVerifyAsync = vi.fn();

    service = new AuthService(
      {
        user: { create: mockUserCreate, findUnique: mockUserFindUnique },
        refreshToken: {
          create: mockRefreshCreate,
          findUnique: mockRefreshFindUnique,
          updateMany: mockRefreshUpdateMany,
        },
        $transaction: mockTransaction,
      } as unknown as PrismaService,
      {
        signAsync: mockSignAsync,
        verifyAsync: mockVerifyAsync,
      } as unknown as JwtService,
    );
  });

  afterAll(() => {
    if (previousAccessSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = previousAccessSecret;
    }

    if (previousRefreshSecret === undefined) {
      delete process.env.JWT_REFRESH_SECRET;
    } else {
      process.env.JWT_REFRESH_SECRET = previousRefreshSecret;
    }
  });

  it('normalizes registration data and never returns the password hash', async () => {
    const createdUser = {
      id: userId,
      name: 'FindIt User',
      email: 'user@example.invalid',
      phone: null,
      role: 'USER',
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
    };
    mockUserCreate.mockResolvedValue(createdUser);

    const result = await service.register({
      name: '  FindIt User  ',
      email: ' USER@example.invalid ',
      password: 'a-strong-password',
      phone: '   ',
    });

    expect(mockUserCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          name: 'FindIt User',
          email: 'user@example.invalid',
          passwordHash: expect.stringMatching(/^\$argon2id\$/),
          phone: null,
        },
        select: expect.not.objectContaining({ passwordHash: true }),
      }),
    );
    expect(result).toEqual(createdUser);
    expect(result).not.toHaveProperty('passwordHash');
  });

  it('maps duplicate registration emails to a conflict', async () => {
    mockUserCreate.mockRejectedValue({ code: 'P2002' });

    await expect(
      service.register({
        name: 'FindIt User',
        email: 'user@example.invalid',
        password: 'a-strong-password',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects login when the account does not exist', async () => {
    mockUserFindUnique.mockResolvedValue(null);

    await expect(
      service.login({
        email: 'missing@example.invalid',
        password: 'wrong-password',
      }),
    ).rejects.toThrow(UnauthorizedException);
    expect(mockRefreshCreate).not.toHaveBeenCalled();
  });

  it('creates a hashed refresh session after successful password verification', async () => {
    const passwordHash = await argon2.hash('correct-password', {
      type: argon2.argon2id,
    });
    mockUserFindUnique.mockResolvedValue({
      id: userId,
      name: 'FindIt User',
      email: 'user@example.invalid',
      phone: null,
      role: 'USER',
      passwordHash,
    });
    mockSignAsync
      .mockResolvedValueOnce('new-refresh-token')
      .mockResolvedValueOnce('new-access-token');

    const result = await service.login({
      email: ' USER@example.invalid ',
      password: 'correct-password',
    });

    expect(result).toMatchObject({
      user: {
        id: userId,
        email: 'user@example.invalid',
        role: 'USER',
      },
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
    });
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(mockRefreshCreate).toHaveBeenCalledWith({
      data: {
        userId,
        familyId: expect.any(String),
        tokenHash: createHash('sha256')
          .update('new-refresh-token')
          .digest('hex'),
        expiresAt: expect.any(Date),
      },
    });
  });

  it('rotates a valid refresh token atomically and persists only its hash', async () => {
    const oldToken = 'old-refresh-token';
    const stored = {
      id: 'stored-refresh-token',
      userId,
      familyId,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: userId,
        email: 'user@example.invalid',
        role: 'USER',
      },
    };
    mockVerifyAsync.mockResolvedValue({
      sub: userId,
      jti: 'old-token-id',
      familyId,
      typ: 'refresh',
    });
    mockRefreshFindUnique.mockResolvedValue(stored);
    mockSignAsync
      .mockResolvedValueOnce('rotated-refresh-token')
      .mockResolvedValueOnce('rotated-access-token');

    await expect(service.refresh(oldToken)).resolves.toEqual({
      accessToken: 'rotated-access-token',
      refreshToken: 'rotated-refresh-token',
    });

    expect(mockRefreshFindUnique).toHaveBeenCalledWith({
      where: {
        tokenHash: createHash('sha256').update(oldToken).digest('hex'),
      },
      include: { user: true },
    });
    expect(mockTransactionUpdateMany).toHaveBeenCalledWith({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(mockTransactionCreate).toHaveBeenCalledWith({
      data: {
        userId,
        familyId,
        tokenHash: createHash('sha256')
          .update('rotated-refresh-token')
          .digest('hex'),
        expiresAt: expect.any(Date),
      },
    });
    expect(mockTransaction).toHaveBeenCalledTimes(1);
  });

  it('revokes a refresh-token family when a rotated token is reused', async () => {
    mockVerifyAsync.mockResolvedValue({
      sub: userId,
      jti: 'reused-token-id',
      familyId,
      typ: 'refresh',
    });
    mockRefreshFindUnique.mockResolvedValue({
      id: 'revoked-refresh-token',
      userId,
      familyId,
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: userId, email: 'user@example.invalid', role: 'USER' },
    });

    await expect(service.refresh('reused-refresh-token')).rejects.toThrow(
      UnauthorizedException,
    );
    expect(mockRefreshUpdateMany).toHaveBeenCalledWith({
      where: { familyId, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it('rejects expired JWT refresh tokens before looking up a session', async () => {
    mockVerifyAsync.mockRejectedValue(new Error('expired'));

    await expect(service.refresh('expired-refresh-token')).rejects.toThrow(
      UnauthorizedException,
    );
    expect(mockRefreshFindUnique).not.toHaveBeenCalled();
  });

  it('revokes a database-expired refresh session', async () => {
    mockVerifyAsync.mockResolvedValue({
      sub: userId,
      jti: 'expired-token-id',
      familyId,
      typ: 'refresh',
    });
    mockRefreshFindUnique.mockResolvedValue({
      id: 'expired-refresh-token',
      userId,
      familyId,
      revokedAt: null,
      expiresAt: new Date(Date.now() - 1),
      user: { id: userId, email: 'user@example.invalid', role: 'USER' },
    });

    await expect(service.refresh('expired-refresh-token')).rejects.toThrow(
      UnauthorizedException,
    );
    expect(mockRefreshUpdateMany).toHaveBeenCalledWith({
      where: { id: 'expired-refresh-token', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });
});
