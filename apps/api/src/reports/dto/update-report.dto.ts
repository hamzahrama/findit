import {
    IsDateString,
    IsEnum,
    IsNumber,
    IsOptional,
    IsString,
    Max,
    MaxLength,
    Min,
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
    @IsNumber({ allowNaN: false, allowInfinity: false })
    @Min(-90)
    @Max(90)
    latitude?: number | null;

    @IsOptional()
    @IsNumber({ allowNaN: false, allowInfinity: false })
    @Min(-180)
    @Max(180)
    longitude?: number | null;

    @IsOptional()
    @IsDateString()
    eventDate?: string;
}
