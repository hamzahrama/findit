import {
    Controller,
    Get,
    Param,
    ParseUUIDPipe,
    Patch,
    Query,
    Req,
    UseGuards,
} from '@nestjs/common';
import {
    ApiBearerAuth,
    ApiOperation,
    ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { ListNotificationsDto } from './dto/list-notifications.dto.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('Notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
    constructor(private readonly notifications: NotificationsService) {}

    @Get('unread-count')
    @ApiOperation({ summary: 'Get current user unread notification count' })
    findUnreadCount(@Req() request: AuthenticatedRequest) {
        return this.notifications.findUnreadCount(request.user.sub);
    }

    @Get()
    @ApiOperation({ summary: 'List current user notifications' })
    findForUser(
        @Req() request: AuthenticatedRequest,
        @Query() query: ListNotificationsDto,
    ) {
        return this.notifications.findForUser(request.user.sub, query);
    }

    @Patch('read-all')
    @ApiOperation({ summary: 'Mark all current user notifications as read' })
    markAllAsRead(@Req() request: AuthenticatedRequest) {
        return this.notifications.markAllAsRead(request.user.sub);
    }

    @Patch(':notificationId/read')
    @ApiOperation({ summary: 'Mark one current user notification as read' })
    markAsRead(
        @Req() request: AuthenticatedRequest,
        @Param('notificationId', ParseUUIDPipe) notificationId: string,
    ) {
        return this.notifications.markAsRead(
            request.user.sub,
            notificationId,
        );
    }
}
