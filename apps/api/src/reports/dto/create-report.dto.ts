import {
    ArrayMaxSize,
    IsArray,
    IsDateString,
    IsEnum,
    IsOptional,
    IsString,
    IsUrl,
    IsNumber,
    Max,
    MaxLength,
    Min,
    MinLength,
    ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum ReportType {
    LOST = 'LOST',
    FOUND = 'FOUND',
}

export class ReportImageInputDto {
    @IsUrl({ require_tld: false })
    @MaxLength(1000)
    imageUrl!: string;

    @IsString()
    @MinLength(1)
    @MaxLength(500)
    storagePath!: string;
}

export class CreateReportDto {
    @IsEnum(ReportType)
    type!: ReportType;

    @IsString()
    @MinLength(3)
    @MaxLength(150)
    title!: string;

    @IsString()
    @MinLength(10)
    @MaxLength(2000)
    description!: string;

    @IsString()
    @MinLength(2)
    @MaxLength(60)
    category!: string;

    @IsString()
    @MinLength(2)
    @MaxLength(200)
    location!: string;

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

    @IsDateString()
    eventDate!: string;

    @IsOptional()
    @IsArray()
    @ArrayMaxSize(5)
    @ValidateNested({ each: true })
    @Type(() => ReportImageInputDto)
    images?: ReportImageInputDto[];
}
