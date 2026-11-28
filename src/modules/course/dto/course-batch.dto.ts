import { Type } from 'class-transformer';
import {
  IsDateString, IsEnum, IsInt, IsNumberString,
  IsOptional, IsString, IsUUID, Matches,
  Max, MaxLength, Min, MinLength,
} from 'class-validator';

import { CourseStatus } from '../entities/course.entity';
import { BatchStatus } from '../entities/course-batch.entity';
import { EnrollmentStatus } from '../entities/course-enrollment.entity';

export class CreateCourseDto {
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9_-]{1,39}$/)
  code: string;

  @IsString()
  @MinLength(2)
  @MaxLength(180)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  syllabus?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  duration?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  prerequisites?: string;

  @IsNumberString()
  @Matches(/^\d{1,10}(\.\d{1,2})?$/)
  standardFee: string;
}

export class UpdateCourseDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  syllabus?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  duration?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  prerequisites?: string | null;

  @IsOptional()
  @IsNumberString()
  @Matches(/^\d{1,10}(\.\d{1,2})?$/)
  standardFee?: string;

  @IsOptional()
  @IsEnum(CourseStatus)
  status?: CourseStatus;
}

export class CreateBatchDto {
  @IsUUID()
  courseId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  batchCode: string;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  title?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  schedule?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  capacity?: number;

  @IsOptional()
  @IsUUID()
  instructorId?: string;
}

export class UpdateBatchDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  title?: string | null;

  @IsOptional()
  @IsDateString()
  startDate?: string | null;

  @IsOptional()
  @IsDateString()
  endDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  schedule?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  capacity?: number | null;

  @IsOptional()
  @IsUUID()
  instructorId?: string | null;

  @IsOptional()
  @IsEnum(BatchStatus)
  status?: BatchStatus;
}

export class CreateEnrollmentDto {
  @IsUUID()
  studentId: string;

  @IsUUID()
  batchId: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

// =====================================
// ENROLLMENT STATUS & COMPLETION
// =====================================

export class EnrollmentStatusDto {
  @IsEnum(EnrollmentStatus)
  status: EnrollmentStatus;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;

  // Actual Course Completion Date

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Completion date must be in YYYY-MM-DD format',
  })
  @IsDateString({ strict: true })
  completedOn?: string;
}

export class TransferEnrollmentDto {
  @IsUUID()
  targetBatchId: string;

  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  reason: string;
}

export class PaginationDto {
  @IsOptional()
  @IsString()
  @MaxLength(180)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class BatchQueryDto extends PaginationDto {
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsEnum(BatchStatus)
  status?: BatchStatus;
}

export class EnrollmentQueryDto extends PaginationDto {
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsUUID()
  batchId?: string;

  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsEnum(EnrollmentStatus)
  status?: EnrollmentStatus;
}