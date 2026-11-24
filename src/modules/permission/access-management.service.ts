
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { User } from '../user/entities/user.entity';
import { Department } from './entities/department.entity';
import { UserAccess } from './entities/user-access.entity';
import { Permission } from './entities/permission.entity';
import { Role, SystemRole } from './entities/role.entity';

import {
  AssignPermissionsDto,
  CreateDepartmentDto,
  UpdateDepartmentDto,
} from './dto/access-management.dto';

@Injectable()
export class AccessManagementService {
  constructor(
    @InjectRepository(Department)
    private readonly departmentRepository:
      Repository<Department>,

    @InjectRepository(UserAccess)
    private readonly userAccessRepository:
      Repository<UserAccess>,

    @InjectRepository(User)
    private readonly userRepository:
      Repository<User>,

    @InjectRepository(Permission)
    private readonly permissionRepository:
      Repository<Permission>,

    @InjectRepository(Role)
    private readonly roleRepository:
      Repository<Role>,
  ) {}

  private async getDepartment(id: string) {
    const department =
      await this.departmentRepository.findOne({
        where: { id },
        relations: { permissions: true },
      });

    if (!department) {
      throw new NotFoundException(
        'Department not found',
      );
    }

    return department;
  }

  private async getUser(id: string) {
    const user = await this.userRepository.findOne({
      where: { id },
      relations: { role: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (
      user.role?.name === SystemRole.SUPER_ADMIN
    ) {
      throw new ForbiddenException(
        'SUPER_ADMIN access cannot be modified',
      );
    }

    return user;
  }

  private async resolvePermissions(
    ids: string[],
  ): Promise<Permission[]> {
    if (ids.length === 0) {
      return [];
    }

    const permissions =
      await this.permissionRepository.findBy({
        id: In(ids),
      });

    if (permissions.length !== ids.length) {
      throw new BadRequestException(
        'One or more permission IDs are invalid',
      );
    }

    return permissions;
  }

  private async getOrCreateUserAccess(
    user: User,
  ) {
    let access =
      await this.userAccessRepository.findOne({
        where: {
          user: { id: user.id },
        },
        relations: {
          department: true,
          permissions: true,
        },
      });

    if (!access) {
      access = this.userAccessRepository.create({
        user,
        department: null,
        permissions: [],
      });

      try {
        access =
          await this.userAccessRepository.save(access);
      } catch (error) {
        // Concurrent requests may have created the record.
        access =
          await this.userAccessRepository.findOne({
            where: {
              user: { id: user.id },
            },
            relations: {
              department: true,
              permissions: true,
            },
          });

        if (!access) throw error;
      }
    }

    return access;
  }

  // =========================================
  // DEPARTMENTS
  // =========================================

  async createDepartment(dto: CreateDepartmentDto) {
    const name = dto.name.trim();

    const existing =
      await this.departmentRepository
        .createQueryBuilder('department')
        .where(
          'LOWER(department.name) = LOWER(:name)',
          { name },
        )
        .getOne();

    if (existing) {
      throw new ConflictException(
        'Department already exists',
      );
    }

    const department =
      this.departmentRepository.create({
        name,
        description: dto.description?.trim() || null,
        isActive: true,
        permissions: [],
      });

    return this.departmentRepository.save(
      department,
    );
  }

  async findDepartments() {
    return this.departmentRepository.find({
      relations: { permissions: true },
      order: { name: 'ASC' },
    });
  }

  async updateDepartment(
    id: string,
    dto: UpdateDepartmentDto,
  ) {
    const department =
      await this.getDepartment(id);

    if (dto.name !== undefined) {
      const name = dto.name.trim();

      const duplicate =
        await this.departmentRepository
          .createQueryBuilder('department')
          .where(
            'LOWER(department.name) = LOWER(:name)',
            { name },
          )
          .andWhere('department.id != :id', { id })
          .getOne();

      if (duplicate) {
        throw new ConflictException(
          'Department name already exists',
        );
      }

      department.name = name;
    }

    if (dto.description !== undefined) {
      department.description =
        dto.description?.trim() || null;
    }

    if (dto.isActive !== undefined) {
      department.isActive = dto.isActive;
    }

    return this.departmentRepository.save(
      department,
    );
  }

  async setDepartmentPermissions(
    departmentId: string,
    dto: AssignPermissionsDto,
  ) {
    const department =
      await this.getDepartment(departmentId);

    department.permissions =
      await this.resolvePermissions(
        dto.permissionIds,
      );

    const updated =
      await this.departmentRepository.save(
        department,
      );

    return {
      message:
        'Department permissions updated successfully',
      department: updated,
    };
  }

  // =========================================
  // USER DEPARTMENT
  // =========================================

  async assignUserDepartment(
    userId: string,
    departmentId: string | null,
  ) {
    const user = await this.getUser(userId);

    let department: Department | null = null;

    if (departmentId !== null) {
      department =
        await this.getDepartment(departmentId);

      if (!department.isActive) {
        throw new BadRequestException(
          'Cannot assign an inactive department',
        );
      }
    }

    const access =
      await this.getOrCreateUserAccess(user);

    access.department = department;

    await this.userAccessRepository.save(
      access,
    );

    return {
      message:
        'User department updated successfully',
      userId,
      department: department
        ? {
            id: department.id,
            name: department.name,
          }
        : null,
    };
  }

  // =========================================
  // INDIVIDUAL USER PERMISSIONS
  // =========================================

  async setUserPermissions(
    userId: string,
    dto: AssignPermissionsDto,
  ) {
    const user = await this.getUser(userId);

    const access =
      await this.getOrCreateUserAccess(user);

    access.permissions =
      await this.resolvePermissions(
        dto.permissionIds,
      );

    await this.userAccessRepository.save(
      access,
    );

    return {
      message:
        'User permissions updated successfully',
      userId,
      permissions: access.permissions.map(
        (permission) => permission.name,
      ),
    };
  }

  async getUserAccess(userId: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: {
        role: { permissions: true },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const access =
      await this.userAccessRepository.findOne({
        where: {
          user: { id: userId },
        },
        relations: {
          department: {
            permissions: true,
          },
          permissions: true,
        },
      });

    const rolePermissions =
      user.role?.permissions ?? [];

    const departmentPermissions =
      access?.department?.isActive
        ? access.department.permissions ?? []
        : [];

    const individualPermissions =
      access?.permissions ?? [];

    const effective = new Set<string>();

    for (const permission of [
      ...rolePermissions,
      ...departmentPermissions,
      ...individualPermissions,
    ]) {
      effective.add(permission.name);
    }

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role?.name ?? null,
      },
      department: access?.department
        ? {
            id: access.department.id,
            name: access.department.name,
            isActive: access.department.isActive,
          }
        : null,
      rolePermissions: rolePermissions.map(
        (p) => p.name,
      ),
      departmentPermissions:
        departmentPermissions.map((p) => p.name),
      individualPermissions:
        individualPermissions.map((p) => p.name),
      effectivePermissions:
        user.role?.name === SystemRole.SUPER_ADMIN
          ? ['*']
          : [...effective].sort(),
    };
  }

  // =========================================
  // ROLE PERMISSIONS
  // =========================================

  async setRolePermissions(
    roleName: string,
    dto: AssignPermissionsDto,
  ) {
    if (
      roleName !== SystemRole.ADMIN &&
      roleName !== SystemRole.STAFF
    ) {
      throw new BadRequestException(
        'Only ADMIN or STAFF role permissions can be edited',
      );
    }

    const role = await this.roleRepository.findOne({
      where: { name: roleName },
      relations: { permissions: true },
    });

    if (!role) {
      throw new NotFoundException(
        'Role not found',
      );
    }

    role.permissions =
      await this.resolvePermissions(
        dto.permissionIds,
      );

    await this.roleRepository.save(role);

    return {
      message:
        'Role permissions updated successfully',
      role: role.name,
      permissions: role.permissions.map(
        (permission) => permission.name,
      ),
    };
  }

  async getRolesWithPermissions() {
    const roles =
      await this.roleRepository.find({
        relations: { permissions: true },
        order: { name: 'ASC' },
      });

    return roles.map((role) => ({
      id: role.id,
      name: role.name,
      description: role.description,
      permissions: role.permissions.map(
        (permission) => ({
          id: permission.id,
          name: permission.name,
        }),
      ),
    }));
  }

  // =========================================
  // PERMISSION CATALOG
  // =========================================

  async getPermissionCatalog() {
    return this.permissionRepository.find({
      relations: { group: true },
      order: { name: 'ASC' },
    });
  }
}
