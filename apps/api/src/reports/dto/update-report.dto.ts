import {
    IsDateString,
    IsEnum,
    IsOptional,
    IsString,
    MaxLength,
    MinLength,
} from 'class-validator';
import { ReportType } from './create-report.dto.js';

export class UpdateReportDto {
    @IsOptional()
    @IsEnum(ReportType)
    type?: ReportType;

    @IsOptional()
    @IsString()
    @MinLength(3)
    @MaxLength(150)
    title?: string;

    @IsOptional()
    @IsString()
    @MinLength(10)
    @MaxLength(2000)
    description?: string;

    @IsOptional()
    @IsString()
    @MinLength(2)
    @MaxLength(60)
    category?: string;

    @IsOptional()
    @IsString()
    @MinLength(2)
    @MaxLength(200)
    location?: string;

    @IsOptional()
    @IsDateString()
    eventDate?: string;
}
