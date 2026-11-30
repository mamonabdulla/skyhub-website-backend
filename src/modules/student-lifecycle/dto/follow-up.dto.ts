import {
  IsString,
  IsOptional,
  IsEnum,
  IsUUID,
  IsISO8601,
  IsBoolean,
  MinLength,
  MaxLength,
  Matches,
} from 'class-validator';

import {
  FollowUpType,
  FollowUpChannel,
  FollowUpPriority,
  FollowUpOutcome,
} from '../entities/student-follow-up.entity';

export class CreateFollowUpDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsEnum(FollowUpType)
  followUpType?: FollowUpType;

  @IsOptional()
  @IsEnum(FollowUpChannel)
  channel?: FollowUpChannel;

  @IsOptional()
  @IsEnum(FollowUpPriority)
  priority?: FollowUpPriority;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  scheduledOn: string;

  @IsOptional()
  @IsUUID()
  assignedToId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;
}

export class UpdateFollowUpDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsEnum(FollowUpType)
  followUpType?: FollowUpType;

  @IsOptional()
  @IsEnum(FollowUpChannel)
  channel?: FollowUpChannel;

  @IsOptional()
  @IsEnum(FollowUpPriority)
  priority?: FollowUpPriority;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  scheduledOn?: string;

  @IsOptional()
  @IsUUID()
  assignedToId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;
}

export class CompleteFollowUpDto {
  @IsEnum(FollowUpOutcome)
  outcome: FollowUpOutcome;

  @IsOptional()
  @IsEnum(FollowUpChannel)
  channel?: FollowUpChannel;

  @IsOptional()
  @IsISO8601({
    strict: true,
    strictSeparator: true,
  })
  contactedAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  nextFollowUpOn?: string;

  @IsOptional()
  @IsBoolean()
  createNextFollowUp?: boolean;
}

export class CancelFollowUpDto {
  @IsString()
  @MinLength(3)
  @MaxLength(3000)
  reason: string;
}