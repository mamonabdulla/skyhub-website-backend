
import { Type } from 'class-transformer';

import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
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
  AcademicAssessmentStatus,
  AcademicAssessmentType,
} from '../entities/academic-assessment.entity';

import {
  AcademicResultStatus,
} from '../entities/academic-assessment-result.entity';

// =====================================
// CREATE ASSESSMENT
// =====================================

export class CreateAcademicAssessmentDto {
  @IsUUID()
  batchId: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title: string;

  @IsEnum(AcademicAssessmentType)
  type: AcademicAssessmentType;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  assessmentDate?: string;

  @Type(() => Number)
  @IsNumber({
    maxDecimalPlaces: 2,
    allowNaN: false,
    allowInfinity: false,
  })
  @Min(0.01)
  @Max(99999999.99)
  maxMarks: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({
    maxDecimalPlaces: 2,
    allowNaN: false,
    allowInfinity: false,
  })
  @Min(0)
  @Max(99999999.99)
  passMarks?: number;
}

// =====================================
// UPDATE ASSESSMENT
// =====================================

export class UpdateAcademicAssessmentDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsEnum(AcademicAssessmentType)
  type?: AcademicAssessmentType;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  assessmentDate?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({
    maxDecimalPlaces: 2,
    allowNaN: false,
    allowInfinity: false,
  })
  @Min(0.01)
  @Max(99999999.99)
  maxMarks?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({
    maxDecimalPlaces: 2,
    allowNaN: false,
    allowInfinity: false,
  })
  @Min(0)
  @Max(99999999.99)
  passMarks?: number;

  @IsOptional()
  @IsEnum(AcademicAssessmentStatus)
  status?: AcademicAssessmentStatus;
}

// =====================================
// STUDENT RESULT INPUT
// =====================================

export class AcademicResultItemDto {
  @IsUUID()
  enrollmentId: string;

  @IsEnum(AcademicResultStatus)
  status: AcademicResultStatus;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({
    maxDecimalPlaces: 2,
    allowNaN: false,
    allowInfinity: false,
  })
  @Min(0)
  @Max(99999999.99)
  marksObtained?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  feedback?: string | null;
}

// =====================================
// BULK MARKS ENTRY
// =====================================

export class SaveAcademicResultsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => AcademicResultItemDto)
  results: AcademicResultItemDto[];
}

// =====================================
// ASSESSMENT LIST FILTER
// =====================================

export class AcademicAssessmentQueryDto {
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsUUID()
  batchId?: string;

  @IsOptional()
  @IsEnum(AcademicAssessmentType)
  type?: AcademicAssessmentType;

  @IsOptional()
  @IsEnum(AcademicAssessmentStatus)
  status?: AcademicAssessmentStatus;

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
// STUDENT ACADEMIC REPORT FILTER
// =====================================

export class StudentAcademicReportQueryDto {
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsUUID()
  batchId?: string;
}
