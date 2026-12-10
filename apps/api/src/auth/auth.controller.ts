import {
    Body,
    Controller,
    Get,
    HttpCode,
    HttpStatus,
    Post,
    Req,
    Res,
    UseGuards,
} from '@nestjs/common';
import {
    ApiOperation,
    ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { AuthRateLimitGuard } from './auth-rate-limit.guard.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import type { AuthenticatedRequest } from './jwt-auth.guard.js';

const COOKIE_NAME = 'refreshToken';
const COOKIE_PATH = '/api/v1/auth';
const COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
    constructor(private readonly auth: AuthService) { }

    private cookieOptions() {
        return {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax' as const,
            path: COOKIE_PATH,
            maxAge: COOKIE_MAX_AGE,
        };
    }

    private setRefreshCookie(response: Response, token: string) {
        response.cookie(COOKIE_NAME, token, this.cookieOptions());
    }

    private clearRefreshCookie(response: Response) {
        response.clearCookie(COOKIE_NAME, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            path: COOKIE_PATH,
        });
    }

    @Get('me')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Get current authenticated user' })
    getProfile(@Req() request: AuthenticatedRequest) {
        return this.auth.getProfile(request.user.sub);
    }

    @Post('register')
    @UseGuards(AuthRateLimitGuard)
    @ApiOperation({ summary: 'Register a new user' })
    register(@Body() dto: RegisterDto) {
        return this.auth.register(dto);
    }

    @Post('login')
    @UseGuards(AuthRateLimitGuard)
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Login and receive access token' })
    async login(
        @Body() dto: LoginDto,
        @Res({ passthrough: true }) response: Response,
    ) {
        const result = await this.auth.login(dto);

        this.setRefreshCookie(response, result.refreshToken);

        return {
            user: result.user,
            accessToken: result.accessToken,
        };
    }

    @Post('refresh')
    @UseGuards(AuthRateLimitGuard)
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Rotate refresh token' })
    async refresh(
        @Req() request: Request,
        @Res({ passthrough: true }) response: Response,
    ) {
        const token = request.cookies?.[COOKIE_NAME];

        if (!token || typeof token !== 'string') {
            this.clearRefreshCookie(response);
            return this.auth.refresh('');
        }

        const result = await this.auth.refresh(token);

        this.setRefreshCookie(response, result.refreshToken);

        return {
            accessToken: result.accessToken,
        };
    }

    @Post('logout')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Revoke refresh token and logout' })
    async logout(
        @Req() request: Request,
        @Res({ passthrough: true }) response: Response,
    ) {
        const token = request.cookies?.[COOKIE_NAME];

        await this.auth.logout(typeof token === 'string' ? token : undefined);
        this.clearRefreshCookie(response);

        return { message: 'Logout berhasil' };
    }
}