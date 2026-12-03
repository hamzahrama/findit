import {
    ArrayMaxSize,
    IsArray,
    IsDateString,
    IsEnum,
    IsOptional,
    IsString,
    IsUrl,
    MaxLength,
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

    @IsDateString()
    eventDate!: string;

    @IsOptional()
    @IsArray()
    @ArrayMaxSize(5)
    @ValidateNested({ each: true })
    @Type(() => ReportImageInputDto)
    images?: ReportImageInputDto[];
}
