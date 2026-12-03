import {
    ConflictException,
    Injectable,
    UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';

const ACCESS_TOKEN_TTL = '15m';
const REFRESH_TOKEN_TTL = '7d';
const REFRESH_TOKEN_MS = 7 * 24 * 60 * 60 * 1000;

interface RefreshPayload {
    sub: string;
    jti: string;
    familyId: string;
    typ: 'refresh';
}

@Injectable()
export class AuthService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly jwt: JwtService,
    ) { }

    private get accessSecret(): string {
        const secret = process.env.JWT_ACCESS_SECRET;
        if (!secret) throw new Error('JWT_ACCESS_SECRET is not configured');
        return secret;
    }

    private get refreshSecret(): string {
        const secret = process.env.JWT_REFRESH_SECRET;
        if (!secret) throw new Error('JWT_REFRESH_SECRET is not configured');
        return secret;
    }

    private hashToken(token: string): string {
        return createHash('sha256').update(token).digest('hex');
    }

    private async createAccessToken(user: {
        id: string;
        email: string;
        role: string;
    }): Promise<string> {
        return this.jwt.signAsync(
            {
                sub: user.id,
                email: user.email,
                role: user.role,
                typ: 'access',
            },
            {
                secret: this.accessSecret,
                expiresIn: ACCESS_TOKEN_TTL,
                algorithm: 'HS256',
            },
        );
    }

    private async createRefreshToken(
        userId: string,
        familyId: string,
    ): Promise<string> {
        return this.jwt.signAsync(
            {
                sub: userId,
                jti: randomUUID(),
                familyId,
                typ: 'refresh',
            },
            {
                secret: this.refreshSecret,
                expiresIn: REFRESH_TOKEN_TTL,
                algorithm: 'HS256',
            },
        );
    }

    private async createSession(user: {
        id: string;
        email: string;
        role: string;
    }) {
        const familyId = randomUUID();
        const refreshToken = await this.createRefreshToken(user.id, familyId);

        await this.prisma.refreshToken.create({
            data: {
                userId: user.id,
                familyId,
                tokenHash: this.hashToken(refreshToken),
                expiresAt: new Date(Date.now() + REFRESH_TOKEN_MS),
            },
        });

        return {
            accessToken: await this.createAccessToken(user),
            refreshToken,
        };
    }

    async register(dto: RegisterDto) {
        const email = dto.email.trim().toLowerCase();
        const passwordHash = await argon2.hash(dto.password, {
            type: argon2.argon2id,
        });

        try {
            const user = await this.prisma.user.create({
                data: {
                    name: dto.name.trim(),
                    email,
                    passwordHash,
                    phone: dto.phone?.trim() || null,
                },
                select: {
                    id: true,
                    name: true,
                    email: true,
                    phone: true,
                    role: true,
                    createdAt: true,
                },
            });

            return user;
        } catch (error) {
            if (
                typeof error === 'object' &&
                error !== null &&
                'code' in error &&
                error.code === 'P2002'
            ) {
                throw new ConflictException('Email sudah terdaftar');
            }
            throw error;
        }
    }

    async login(dto: LoginDto) {
        const email = dto.email.trim().toLowerCase();

        const user = await this.prisma.user.findUnique({
            where: { email },
        });

        if (!user || !(await argon2.verify(user.passwordHash, dto.password))) {
            throw new UnauthorizedException('Email atau password salah');
        }

        const tokens = await this.createSession(user);

        return {
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                role: user.role,
            },
            ...tokens,
        };
    }

    async refresh(token: string) {
        let payload: RefreshPayload;

        try {
            payload = await this.jwt.verifyAsync<RefreshPayload>(token, {
                secret: this.refreshSecret,
                algorithms: ['HS256'],
            });
        } catch {
            throw new UnauthorizedException('Refresh token tidak valid');
        }

        if (
            payload.typ !== 'refresh' ||
            !payload.sub ||
            !payload.jti ||
            !payload.familyId
        ) {
            throw new UnauthorizedException('Refresh token tidak valid');
        }

        const tokenHash = this.hashToken(token);

        const stored = await this.prisma.refreshToken.findUnique({
            where: { tokenHash },
            include: { user: true },
        });

        if (
            !stored ||
            stored.userId !== payload.sub ||
            stored.familyId !== payload.familyId
        ) {
            throw new UnauthorizedException('Refresh token tidak valid');
        }

        if (stored.revokedAt) {
            // Reuse detection: revoke every active token in this family.
            await this.prisma.refreshToken.updateMany({
                where: {
                    familyId: stored.familyId,
                    revokedAt: null,
                },
                data: { revokedAt: new Date() },
            });

            throw new UnauthorizedException('Refresh token sudah digunakan');
        }

        if (stored.expiresAt <= new Date()) {
            await this.prisma.refreshToken.updateMany({
                where: { id: stored.id, revokedAt: null },
                data: { revokedAt: new Date() },
            });

            throw new UnauthorizedException('Refresh token sudah kedaluwarsa');
        }

        const newRefreshToken = await this.createRefreshToken(
            stored.userId,
            stored.familyId,
        );

        const result = await this.prisma.$transaction(async (tx) => {
            const revoked = await tx.refreshToken.updateMany({
                where: {
                    id: stored.id,
                    revokedAt: null,
                },
                data: { revokedAt: new Date() },
            });

            if (revoked.count !== 1) {
                await tx.refreshToken.updateMany({
                    where: {
                        familyId: stored.familyId,
                        revokedAt: null,
                    },
                    data: { revokedAt: new Date() },
                });

                return false;
            }

            await tx.refreshToken.create({
                data: {
                    userId: stored.userId,
                    familyId: stored.familyId,
                    tokenHash: this.hashToken(newRefreshToken),
                    expiresAt: new Date(Date.now() + REFRESH_TOKEN_MS),
                },
            });

            return true;
        });

        if (!result) {
            throw new UnauthorizedException('Refresh token sudah digunakan');
        }

        return {
            accessToken: await this.createAccessToken(stored.user),
            refreshToken: newRefreshToken,
        };
    }
    async getProfile(userId: string) {
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                name: true,
                email: true,
                phone: true,
                role: true,
                createdAt: true,
            },
        });

        if (!user) {
            throw new UnauthorizedException('Pengguna tidak ditemukan');
        }

        return user;
    }
    async logout(token?: string) {
        if (!token) return;

        const tokenHash = this.hashToken(token);

        await this.prisma.refreshToken.updateMany({
            where: {
                tokenHash,
                revokedAt: null,
            },
            data: { revokedAt: new Date() },
        });
    }
}