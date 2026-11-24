
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import { Reflector } from '@nestjs/core';

import {
  PERMISSIONS_KEY,
} from '../decorators/permissions.decorator';

import {
  PermissionAccessService,
} from '../../modules/permission/permission-access.service';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissionAccessService:
      PermissionAccessService,
  ) {}

  async canActivate(
    context: ExecutionContext,
  ): Promise<boolean> {
    const requiredPermissions =
      this.reflector.getAllAndOverride<string[]>(
        PERMISSIONS_KEY,
        [
          context.getHandler(),
          context.getClass(),
        ],
      );

    if (
      !requiredPermissions ||
      requiredPermissions.length === 0
    ) {
      return true;
    }

    const request =
      context.switchToHttp().getRequest();

    const user = request.user;

    if (!user?.id) {
      throw new ForbiddenException(
        'Authenticated user required',
      );
    }

    const allowed =
      await this.permissionAccessService.hasPermissions(
        user.id,
        requiredPermissions,
      );

    if (!allowed) {
      throw new ForbiddenException(
        'Insufficient permissions',
      );
    }

    return true;
  }
}
