import { IsIn, IsInt, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class CreateUploadUrlDto {
    @IsString()
    @MinLength(1)
    @MaxLength(255)
    fileName!: string;

    @IsIn(['image/jpeg', 'image/png', 'image/webp'])
    mimeType!: string;

    @IsInt()
    @Min(1)
    @Max(5 * 1024 * 1024)
    fileSize!: number;
}
