import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { CLAIM_VERIFICATION_QUESTION } from '../claims.constants.js';

export class CreateClaimDto {
    @ApiProperty({
        description: CLAIM_VERIFICATION_QUESTION,
        minLength: 10,
        maxLength: 2000,
    })
    @IsString()
    @MinLength(10)
    @MaxLength(2000)
    description!: string;
}
