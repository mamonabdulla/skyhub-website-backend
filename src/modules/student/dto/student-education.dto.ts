
import {
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  Matches,
} from 'class-validator';

export class CreateStudentEducationDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  qualification: string;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  institution?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  boardOrUniversity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  subjectOrGroup?: string;

  @IsOptional()
  @Matches(/^\d{4}$/)
  passingYear?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  result?: string;
}

export class UpdateStudentEducationDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  qualification?: string;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  institution?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  boardOrUniversity?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  subjectOrGroup?: string | null;

  @IsOptional()
  @Matches(/^\d{4}$/)
  passingYear?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  result?: string | null;
}
