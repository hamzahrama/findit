import {
    CanActivate,
    ExecutionContext,
    Injectable,
    UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';


export interface AccessPayload {
    sub: string;
    email: string;
    role: string;
    typ: 'access';
}

export interface AuthenticatedRequest extends Request {
    user: AccessPayload;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
    constructor(private readonly jwt: JwtService) { }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
        const authorization = request.headers.authorization;

        if (!authorization?.startsWith('Bearer ')) {
            throw new UnauthorizedException('Access token diperlukan');
        }

        const token = authorization.slice(7);
        const secret = process.env.JWT_ACCESS_SECRET;

        if (!secret) {
            throw new Error('JWT_ACCESS_SECRET is not configured');
        }

        try {
            const payload = await this.jwt.verifyAsync<AccessPayload>(token, {
                secret,
                algorithms: ['HS256'],
            });

            if (payload.typ !== 'access') {
                throw new UnauthorizedException('Token bukan access token');
            }

            request.user = payload;
            return true;
        } catch {
            throw new UnauthorizedException('Access token tidak valid atau kedaluwarsa');
        }
    }
}