
import { Type } from 'class-transformer';

import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

import {
  AttendanceSessionStatus,
} from '../entities/attendance-session.entity';

import {
  AttendanceStatus,
} from '../entities/attendance-record.entity';

// =====================================
// CREATE CLASS SESSION
// =====================================

export class CreateAttendanceSessionDto {
  @IsUUID()
  batchId: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  sessionDate: string;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  startTime?: string;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  endTime?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  topic: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;
}

// =====================================
// UPDATE CLASS SESSION
// =====================================

export class UpdateAttendanceSessionDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  sessionDate?: string;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  startTime?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  endTime?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  topic?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @IsOptional()
  @IsEnum(AttendanceSessionStatus)
  status?: AttendanceSessionStatus;
}

// =====================================
// ATTENDANCE RECORD INPUT
// =====================================

export class AttendanceMarkItemDto {
  @IsUUID()
  enrollmentId: string;

  @IsEnum(AttendanceStatus)
  status: AttendanceStatus;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  remarks?: string | null;
}

// =====================================
// BULK ATTENDANCE MARKING
// =====================================

export class MarkAttendanceDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => AttendanceMarkItemDto)
  records: AttendanceMarkItemDto[];
}

// =====================================
// SESSION LIST FILTERS
// =====================================

export class AttendanceSessionQueryDto {
  @IsOptional()
  @IsUUID()
  batchId?: string;

  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsEnum(AttendanceSessionStatus)
  status?: AttendanceSessionStatus;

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

// =====================================
// STUDENT ATTENDANCE FILTER
// =====================================

export class StudentAttendanceQueryDto {
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsUUID()
  batchId?: string;
}
