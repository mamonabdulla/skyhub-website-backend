import {
  IsString,
  IsNotEmpty,
  MinLength,
  MaxLength,
  Matches,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

import { Buffer } from 'node:buffer';

// ========================================
// PASSWORD BYTE LENGTH VALIDATOR
// ========================================

@ValidatorConstraint({
  name: 'PasswordMaxByteLength',
  async: false,
})
class PasswordMaxByteLength
  implements ValidatorConstraintInterface
{
  validate(value: unknown): boolean {
    return (
      typeof value === 'string' &&
      Buffer.byteLength(value, 'utf8') <= 72
    );
  }

  defaultMessage(): string {
    return 'Password must not exceed 72 bytes';
  }
}

// ========================================
// RESET PASSWORD DTO
// ========================================

export class ResetPasswordDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-f0-9]{64}$/, {
    message: 'Invalid password reset token',
  })
  token!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8, {
    message: 'Password must be at least 8 characters',
  })
  @MaxLength(72, {
    message: 'Password must not exceed 72 characters',
  })
  @Validate(PasswordMaxByteLength)
  @Matches(/[A-Z]/, {
    message: 'Password must contain an uppercase letter',
  })
  @Matches(/[a-z]/, {
    message: 'Password must contain a lowercase letter',
  })
  @Matches(/[0-9]/, {
    message: 'Password must contain a number',
  })
  @Matches(/[^A-Za-z0-9\s]/, {
    message: 'Password must contain a special character',
  })
  newPassword!: string;
}