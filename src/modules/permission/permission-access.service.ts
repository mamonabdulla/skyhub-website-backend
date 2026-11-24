
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { User } from '../user/entities/user.entity';
import { UserAccess } from './entities/user-access.entity';
import { SystemRole } from './entities/role.entity';

@Injectable()
export class PermissionAccessService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(UserAccess)
    private readonly userAccessRepository:
      Repository<UserAccess>,
  ) {}

  async getEffectivePermissions(userId: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: {
        role: {
          permissions: true,
        },
      },
    });

    if (
      !user ||
      !user.isActive ||
      !user.emailVerified
    ) {
      return {
        allowed: false,
        role: null,
        permissions: [] as string[],
      };
    }

    const role = user.role?.name ?? null;

    if (role === SystemRole.SUPER_ADMIN) {
      return {
        allowed: true,
        role,
        permissions: ['*'],
      };
    }

    const access =
      await this.userAccessRepository.findOne({
        where: {
          user: { id: userId },
        },
        relations: {
          permissions: true,
          department: {
            permissions: true,
          },
        },
      });

    const names = new Set<string>();

    for (const permission of user.role?.permissions ?? []) {
      names.add(permission.name);
    }

    if (access?.department?.isActive) {
      for (
        const permission of
        access.department.permissions ?? []
      ) {
        names.add(permission.name);
      }
    }

    for (const permission of access?.permissions ?? []) {
      names.add(permission.name);
    }

    return {
      allowed: true,
      role,
      permissions: [...names].sort(),
    };
  }

  async hasPermissions(
    userId: string,
    requiredPermissions: string[],
  ): Promise<boolean> {
    const result =
      await this.getEffectivePermissions(userId);

    if (!result.allowed) return false;

    if (
      result.role === SystemRole.SUPER_ADMIN
    ) {
      return true;
    }

    const assigned = new Set(result.permissions);

    return requiredPermissions.every(
      (permission) => assigned.has(permission),
    );
  }
}
