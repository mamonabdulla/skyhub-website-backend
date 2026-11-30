import {
  IsString,
  IsOptional,
  IsEnum,
  IsEmail,
  IsUrl,
  IsUUID,
  Matches,
  MinLength,
  MaxLength,
} from 'class-validator';

import {
  BusinessStatus,
  BusinessType,
  BusinessSource,
} from '../entities/student-business.entity';

import {
  BusinessSupportType,
  BusinessSupportStatus,
} from '../entities/student-business-support.entity';

export class CreateBusinessDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  businessName: string;

  @IsEnum(BusinessType)
  businessType: BusinessType;

  @IsOptional()
  @IsEnum(BusinessSource)
  source?: BusinessSource;

  @IsOptional()
  @IsEnum(BusinessStatus)
  status?: BusinessStatus;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startedOn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  officeAddress?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9\s()-]{7,30}$/)
  businessPhone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(180)
  businessEmail?: string;

  @IsOptional()
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
  })
  @MaxLength(500)
  website?: string;

  @IsOptional()
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
  })
  @MaxLength(500)
  facebookPage?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  tradeLicenseNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  civilAviationRegistration?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  iataNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  notes?: string;
}

export class UpdateBusinessDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  businessName?: string;

  @IsOptional()
  @IsEnum(BusinessType)
  businessType?: BusinessType;

  @IsOptional()
  @IsEnum(BusinessSource)
  source?: BusinessSource;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  officeAddress?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9\s()-]{7,30}$/)
  businessPhone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(180)
  businessEmail?: string;

  @IsOptional()
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
  })
  @MaxLength(500)
  website?: string;

  @IsOptional()
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
  })
  @MaxLength(500)
  facebookPage?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  tradeLicenseNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  civilAviationRegistration?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  iataNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  notes?: string;
}

export class UpdateBusinessStatusDto {
  @IsEnum(BusinessStatus)
  status: BusinessStatus;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startedOn?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  closedOn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  closureReason?: string;
}

// =====================================
// BUSINESS SUPPORT DTOs
// =====================================

export class CreateBusinessSupportDto {
  @IsEnum(BusinessSupportType)
  supportType: BusinessSupportType;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  requestedOn?: string;

  @IsOptional()
  @IsUUID()
  assignedToId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  notes?: string;
}

export class UpdateBusinessSupportDto {
  @IsOptional()
  @IsEnum(BusinessSupportType)
  supportType?: BusinessSupportType;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsUUID()
  assignedToId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  notes?: string;
}

export class UpdateBusinessSupportStatusDto {
  @IsEnum(BusinessSupportStatus)
  status: BusinessSupportStatus;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  completedOn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  outcome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  notes?: string;
}