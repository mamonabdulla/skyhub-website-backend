
import { SetMetadata } from '@nestjs/common';
import { SystemRole } from '../../modules/permission/entities/role.entity';

export const ROLES_KEY = 'roles';

export const Roles = (...roles: SystemRole[]) =>
  SetMetadata(ROLES_KEY, roles);
