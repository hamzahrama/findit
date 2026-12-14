import { Transform } from 'class-transformer';
import { IsNumber, Max, Min } from 'class-validator';

export class ReverseLocationDto {
    @Transform(({ value }) => (value === '' ? Number.NaN : Number(value)))
    @IsNumber({ allowNaN: false, allowInfinity: false })
    @Min(-90)
    @Max(90)
    latitude!: number;

    @Transform(({ value }) => (value === '' ? Number.NaN : Number(value)))
    @IsNumber({ allowNaN: false, allowInfinity: false })
    @Min(-180)
    @Max(180)
    longitude!: number;
}
