import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { MatchesService } from './matches.service.js';

@ApiTags('Matches')
@Controller('matches')
export class MatchesController {
  constructor(private readonly matches: MatchesService) {}

  @Get(':reportId')
  @ApiOperation({
    summary: 'List active public reports that may match this report',
  })
  findCandidates(@Param('reportId', ParseUUIDPipe) reportId: string) {
    return this.matches.findCandidates(reportId);
  }
}
