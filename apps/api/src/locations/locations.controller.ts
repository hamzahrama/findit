import {
    Controller,
    Get,
    Query,
    UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { ReverseLocationDto } from './dto/reverse-location.dto.js';
import { SearchLocationDto } from './dto/search-location.dto.js';
import { LocationsService } from './locations.service.js';

@ApiTags('Locations')
@Controller('locations')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class LocationsController {
    constructor(private readonly locationsService: LocationsService) {}

    @Get('search')
    @ApiOperation({ summary: 'Search for a place using OpenStreetMap data' })
    search(@Query() query: SearchLocationDto) {
        return this.locationsService.search(query.query);
    }

    @Get('reverse')
    @ApiOperation({ summary: 'Find an address near a coordinate' })
    reverse(@Query() query: ReverseLocationDto) {
        return this.locationsService.reverse(
            query.latitude,
            query.longitude,
        );
    }
}
