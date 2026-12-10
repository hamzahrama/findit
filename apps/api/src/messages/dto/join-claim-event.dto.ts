import { IsUUID } from 'class-validator';

export class JoinClaimEventDto {
  @IsUUID()
  claimId!: string;
}
