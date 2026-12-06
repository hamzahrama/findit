import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class RejectClaimDto {
    @ApiProperty({
        description: 'Alasan penolakan klaim yang akan disimpan dan dapat dilihat oleh claimant.',
        minLength: 3,
        maxLength: 1000,
    })
    @IsString()
    @MinLength(3)
    @MaxLength(1000)
    reason!: string;
}
