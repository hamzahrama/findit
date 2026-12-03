import {
    IsDateString,
    IsEnum,
    IsString,
    MaxLength,
    MinLength,
} from 'class-validator';

export enum ReportType {
    LOST = 'LOST',
    FOUND = 'FOUND',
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
}
