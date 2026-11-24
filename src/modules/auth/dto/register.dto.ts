
import {
  IsEmail,
  IsString,
  MinLength,
  IsIn,
} from 'class-validator';

export class RegisterDto {
  @IsString()
  name: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(6)
  password: string;

  // SUPER_ADMIN CAN CREATE ADMIN OR STAFF
  @IsString()
  @IsIn(['ADMIN', 'STAFF'], {
    message: 'Role must be ADMIN or STAFF',
  })
  role: 'ADMIN' | 'STAFF';
}
