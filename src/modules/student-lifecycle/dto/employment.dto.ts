import {
  IsString,
  IsOptional,
  IsEnum,
  IsNumber,
  Min,
  Max,
  MinLength,
  MaxLength,
  Matches,
  IsIn,
} from 'class-validator';

import { Type } from 'class-transformer';

import {
  EmploymentStatus,
  EmploymentType,
  EmploymentSource,
} from '../entities/student-employment.entity';

export class CreateEmploymentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  companyName: string;

  @IsString()
  @MinLength(2)
  @MaxLength(150)
  designation: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  department?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  officeLocation?: string;

  @IsOptional()
  @IsEnum(EmploymentType)
  employmentType?: EmploymentType;

  @IsOptional()
  @IsEnum(EmploymentSource)
  source?: EmploymentSource;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  joiningDate: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({
    maxDecimalPlaces: 2,
    allowNaN: false,
    allowInfinity: false,
  })
  @Min(0)
  @Max(9999999999.99)
  monthlySalary?: number;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  salaryCurrency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  contactPerson?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9\s()-]{7,30}$/)
  contactPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  notes?: string;
}

export class UpdateEmploymentDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  companyName?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  designation?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  department?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  officeLocation?: string;

  @IsOptional()
  @IsEnum(EmploymentType)
  employmentType?: EmploymentType;

  @IsOptional()
  @IsEnum(EmploymentSource)
  source?: EmploymentSource;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({
    maxDecimalPlaces: 2,
    allowNaN: false,
    allowInfinity: false,
  })
  @Min(0)
  @Max(9999999999.99)
  monthlySalary?: number;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  salaryCurrency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  contactPerson?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9\s()-]{7,30}$/)
  contactPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  notes?: string;
}

export class EndEmploymentDto {
  @IsIn([
    EmploymentStatus.RESIGNED,
    EmploymentStatus.TERMINATED,
    EmploymentStatus.CONTRACT_ENDED,
  ])
  status:
    | EmploymentStatus.RESIGNED
    | EmploymentStatus.TERMINATED
    | EmploymentStatus.CONTRACT_ENDED;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  leavingDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  leavingReason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  notes?: string;
}