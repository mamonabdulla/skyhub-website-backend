
import {
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

import {
  AdmissionStatus,
} from '../entities/admission-application.entity';

export class ReviewAdmissionDto {
  @IsEnum(AdmissionStatus)
  status: AdmissionStatus;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  reviewNotes?: string;
}
