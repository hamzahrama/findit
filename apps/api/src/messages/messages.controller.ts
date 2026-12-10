import {
    Body,
    Controller,
    Get,
    Param,
    ParseUUIDPipe,
    Post,
    Req,
    UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { CreateMessageDto } from './dto/create-message.dto.js';
import { MessagesGateway } from './messages.gateway.js';
import { MessagesService } from './messages.service.js';

@ApiTags('Messages')
@Controller('claims/:claimId/messages')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class MessagesController {
    constructor(
        private readonly messagesService: MessagesService,
        private readonly messagesGateway: MessagesGateway,
    ) {}

    @Get()
    @ApiOperation({ summary: 'List messages in a claim conversation' })
    findMessages(
        @Req() request: AuthenticatedRequest,
        @Param('claimId', ParseUUIDPipe) claimId: string,
    ) {
        return this.messagesService.findMessages(request.user.sub, claimId);
    }

    @Post()
    @ApiOperation({ summary: 'Send a message in a claim conversation' })
    async createMessage(
        @Req() request: AuthenticatedRequest,
        @Param('claimId', ParseUUIDPipe) claimId: string,
        @Body() dto: CreateMessageDto,
    ) {
        const message = await this.messagesService.createMessage(
            request.user.sub,
            claimId,
            dto,
        );

        this.messagesGateway.publishMessage(claimId, message);
        return message;
    }
}
