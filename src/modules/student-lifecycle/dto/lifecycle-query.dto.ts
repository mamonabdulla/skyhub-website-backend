import {
  IsOptional,
  IsString,
  IsUUID,
  IsInt,
  IsEnum,
  IsIn,
  Min,
  Max,
  MaxLength,
  Matches,
} from 'class-validator';

import { Type } from 'class-transformer';

import {
  CertificateStatus,
} from '../entities/student-certificate.entity';

import {
  EmploymentStatus,
  EmploymentType,
  EmploymentSource,
} from '../entities/student-employment.entity';

import {
  BusinessStatus,
  BusinessType,
  BusinessSource,
} from '../entities/student-business.entity';

import {
  BusinessSupportStatus,
  BusinessSupportType,
} from '../entities/student-business-support.entity';

import {
  FollowUpType,
  FollowUpStatus,
  FollowUpPriority,
} from '../entities/student-follow-up.entity';

// =====================================
// COMMON PAGINATION & SEARCH
// =====================================

export class LifecycleQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  search?: string;

  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fromDate?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  toDate?: string;
}

// =====================================
// CERTIFICATE QUERY
// =====================================

export class CertificateQueryDto
  extends LifecycleQueryDto
{
  @IsOptional()
  @IsEnum(CertificateStatus)
  status?: CertificateStatus;

  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsUUID()
  batchId?: string;
}

// =====================================
// CERTIFICATE ELIGIBILITY QUERY
// =====================================

export class CertificateEligibilityQueryDto
  extends LifecycleQueryDto
{
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsUUID()
  batchId?: string;
}

// =====================================
// EMPLOYMENT QUERY
// =====================================

export class EmploymentQueryDto
  extends LifecycleQueryDto
{
  @IsOptional()
  @IsEnum(EmploymentStatus)
  status?: EmploymentStatus;

  @IsOptional()
  @IsEnum(EmploymentType)
  employmentType?: EmploymentType;

  @IsOptional()
  @IsEnum(EmploymentSource)
  source?: EmploymentSource;
}

// =====================================
// BUSINESS QUERY
// =====================================

export class BusinessQueryDto
  extends LifecycleQueryDto
{
  @IsOptional()
  @IsEnum(BusinessStatus)
  status?: BusinessStatus;

  @IsOptional()
  @IsEnum(BusinessType)
  businessType?: BusinessType;

  @IsOptional()
  @IsEnum(BusinessSource)
  source?: BusinessSource;
}

// =====================================
// BUSINESS SUPPORT QUERY
// =====================================

export class BusinessSupportQueryDto
  extends LifecycleQueryDto
{
  @IsOptional()
  @IsUUID()
  businessId?: string;

  @IsOptional()
  @IsEnum(BusinessSupportStatus)
  status?: BusinessSupportStatus;

  @IsOptional()
  @IsEnum(BusinessSupportType)
  supportType?: BusinessSupportType;

  @IsOptional()
  @IsUUID()
  assignedToId?: string;
}

// =====================================
// FOLLOW-UP QUERY
// =====================================

export class FollowUpQueryDto
  extends LifecycleQueryDto
{
  @IsOptional()
  @IsEnum(FollowUpStatus)
  status?: FollowUpStatus;

  @IsOptional()
  @IsEnum(FollowUpType)
  followUpType?: FollowUpType;

  @IsOptional()
  @IsEnum(FollowUpPriority)
  priority?: FollowUpPriority;

  @IsOptional()
  @IsUUID()
  assignedToId?: string;

  @IsOptional()
  @IsIn([
    'TODAY',
    'OVERDUE',
    'UPCOMING',
  ])
  scheduleFilter?:
    | 'TODAY'
    | 'OVERDUE'
    | 'UPCOMING';
}