import {
  IsUUID,
  IsString,
  IsOptional,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class IssueCertificateDto {
  @IsUUID()
  enrollmentId: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  issuedOn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  notes?: string;
}

export class RevokeCertificateDto {
  @IsString()
  @MinLength(3)
  @MaxLength(3000)
  reason: string;
}