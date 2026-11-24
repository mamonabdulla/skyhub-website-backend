
import { IsIn } from 'class-validator';

import {
  SystemRole,
} from '../../permission/entities/role.entity';

export class UpdateUserRoleDto {
  @IsIn([
    SystemRole.ADMIN,
    SystemRole.STAFF,
  ])
  role: SystemRole.ADMIN | SystemRole.STAFF;
}
