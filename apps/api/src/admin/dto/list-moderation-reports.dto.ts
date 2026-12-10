import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ReportModerationStatus } from '../../generated/prisma/client.js';

export class ListModerationReportsDto {
    @IsOptional()
    @IsEnum(ReportModerationStatus)
    status?: ReportModerationStatus;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number = 1;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(50)
    limit?: number = 20;
}
