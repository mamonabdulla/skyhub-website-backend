
import {
  IsBoolean,
  IsEmail,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateStudentDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  fullName?: string;

  @IsOptional()
  @Matches(/^\+?[0-9]{10,15}$/)
  phone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(180)
  email?: string | null;

  @IsOptional()
  @Matches(/^\+?[0-9]{10,15}$/)
  alternatePhone?: string | null;

  @IsOptional()
  @IsISO8601({ strict: true })
  dateOfBirth?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  gender?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  presentAddress?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  permanentAddress?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  guardianName?: string | null;

  @IsOptional()
  @Matches(/^\+?[0-9]{10,15}$/)
  guardianPhone?: string | null;

  @IsOptional()
  @Matches(/^\+?[0-9]{10,15}$/)
  emergencyContact?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
