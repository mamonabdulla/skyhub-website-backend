
import { Type } from 'class-transformer';

import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

import {
  FeePaymentMethod,
} from '../entities/student-fee-transaction.entity';

import { IsEnum } from 'class-validator';

// =====================================
// MONEY VALIDATION
// =====================================

// Maximum PostgreSQL DECIMAL(12,2):
// 9999999999.99
// Amounts must be strings to preserve
// decimal precision.

const MONEY_PATTERN =
  /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// =====================================
// CREATE STUDENT FEE ACCOUNT
// =====================================

export class CreateStudentFeeAccountDto {
  @IsUUID()
  enrollmentId: string;

  @IsString()
  @Matches(MONEY_PATTERN)
  courseFee: string;

  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN)
  discountAmount?: string;

  @IsOptional()
  @IsString()
  @Matches(DATE_PATTERN)
  dueDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  remarks?: string | null;
}

// =====================================
// UPDATE STUDENT FEE ACCOUNT
// =====================================

export class UpdateStudentFeeAccountDto {
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN)
  courseFee?: string;

  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN)
  discountAmount?: string;

  @IsOptional()
  @IsString()
  @Matches(DATE_PATTERN)
  dueDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  remarks?: string | null;
}

// =====================================
// SHARED TRANSACTION INPUT
// =====================================

export class FeeTransactionInputDto {
  @IsString()
  @Matches(MONEY_PATTERN)
  amount: string;

  @IsEnum(FeePaymentMethod)
  method: FeePaymentMethod;

  @IsString()
  @Matches(DATE_PATTERN)
  transactionDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  remarks?: string | null;
}

// =====================================
// RECORD PAYMENT
// =====================================

export class RecordFeePaymentDto
  extends FeeTransactionInputDto {}

// =====================================
// RECORD REFUND
// =====================================

export class RecordFeeRefundDto
  extends FeeTransactionInputDto {}

// =====================================
// VOID TRANSACTION
// =====================================

export class VoidFeeTransactionDto {
  @IsString()
  @MinLength(5)
  @MaxLength(3000)
  reason: string;
}

// =====================================
// FEE ACCOUNT LIST FILTER
// =====================================

export class StudentFeeAccountQueryDto {
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsUUID()
  batchId?: string;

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
