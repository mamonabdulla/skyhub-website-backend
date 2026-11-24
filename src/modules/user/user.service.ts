
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';

import {
  EntityManager,
  Repository,
} from 'typeorm';

import * as bcrypt from 'bcrypt';

import { User } from './entities/user.entity';

import {
  Role,
  SystemRole,
} from '../permission/entities/role.entity';

import { UserSession } from '../auth/entities/user-session.entity';

import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { UserQueryDto } from './dto/user-query.dto';

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  // =========================================
  // EXISTING CREATE METHOD
  // =========================================

  async create(data: {
    name: string;
    email: string;
    password: string;
  }) {
    const hashedPassword = await bcrypt.hash(
      data.password,
      10,
    );

    const user = this.userRepository.create({
      ...data,
      password: hashedPassword,
    });

    return this.userRepository.save(user);
  }

  // =========================================
  // SAFE USER RESPONSE
  // =========================================

  private toPublicUser(user: User) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      gender: user.gender,
      avatar: user.avatar,
      role: user.role?.name ?? null,
      isActive: user.isActive,
      emailVerified: user.emailVerified,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  // =========================================
  // GET USER OR FAIL
  // =========================================

  private async getUserOrFail(
    id: string,
  ): Promise<User> {
    const user = await this.userRepository.findOne({
      where: { id },
      relations: {
        role: true,
      },
    });

    if (!user) {
      throw new NotFoundException(
        'User account not found',
      );
    }

    return user;
  }

  // =========================================
  // GET USER WITH TRANSACTION ROW LOCK
  // =========================================

  private async getLockedUserOrFail(
    manager: EntityManager,
    id: string,
  ): Promise<User> {
    // Lock the user row before changing role/status.
    // This coordinates with the existing login transaction.
    const lockedUser = await manager
      .createQueryBuilder(User, 'user')
      .setLock('pessimistic_write')
      .where('user.id = :id', { id })
      .getOne();

    if (!lockedUser) {
      throw new NotFoundException(
        'User account not found',
      );
    }

    const user = await manager.findOne(User, {
      where: { id },
      relations: {
        role: true,
      },
    });

    if (!user) {
      throw new NotFoundException(
        'User account not found',
      );
    }

    return user;
  }

  // =========================================
  // PROTECT SUPER ADMIN
  // =========================================

  private assertManageable(user: User) {
    if (
      user.role?.name === SystemRole.SUPER_ADMIN
    ) {
      throw new ForbiddenException(
        'SUPER_ADMIN accounts cannot be modified from User Management',
      );
    }
  }

  // =========================================
  // REVOKE ALL USER SESSIONS
  // =========================================

  private async revokeAllUserSessions(
    manager: EntityManager,
    userId: string,
  ): Promise<number> {
    const result = await manager
      .createQueryBuilder()
      .delete()
      .from(UserSession)
      .where('userId = :userId', {
        userId,
      })
      .execute();

    return result.affected ?? 0;
  }

  // =========================================
  // USER DIRECTORY
  // SEARCH, FILTER, PAGINATION
  // =========================================

  async findAll(query: UserQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const qb = this.userRepository
      .createQueryBuilder('user')
      .leftJoinAndSelect(
        'user.role',
        'role',
      );

    const search = query.search?.trim();

    if (search) {
      qb.andWhere(
        `(
          LOWER(user.name) LIKE :search
          OR LOWER(user.email) LIKE :search
        )`,
        {
          search: `%${search.toLowerCase()}%`,
        },
      );
    }

    if (query.role) {
      qb.andWhere(
        'role.name = :role',
        {
          role: query.role,
        },
      );
    }

    if (query.status === 'active') {
      qb.andWhere(
        'user.isActive = :active',
        {
          active: true,
        },
      );
    }

    if (query.status === 'inactive') {
      qb.andWhere(
        'user.isActive = :active',
        {
          active: false,
        },
      );
    }

    qb.orderBy(
      'user.createdAt',
      'DESC',
    )
      .addOrderBy(
        'user.id',
        'DESC',
      )
      .skip((page - 1) * limit)
      .take(limit);

    const [users, total] =
      await qb.getManyAndCount();

    return {
      data: users.map((user) =>
        this.toPublicUser(user),
      ),

      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(
          total / limit,
        ),
      },
    };
  }

  // =========================================
  // SINGLE USER DETAILS
  // =========================================

  async findOne(id: string) {
    const user =
      await this.getUserOrFail(id);

    return this.toPublicUser(user);
  }

  // =========================================
  // UPDATE USER INFORMATION
  // =========================================

  async update(
    id: string,
    dto: UpdateUserDto,
  ) {
    const user =
      await this.getUserOrFail(id);

    this.assertManageable(user);

    if (
      dto.name === undefined &&
      dto.phone === undefined &&
      dto.gender === undefined
    ) {
      throw new BadRequestException(
        'No profile fields provided',
      );
    }

    if (dto.name !== undefined) {
      const name = dto.name.trim();

      if (name.length < 2) {
        throw new BadRequestException(
          'Name must contain at least 2 characters',
        );
      }

      user.name = name;
    }

    if (dto.phone !== undefined) {
      user.phone =
        dto.phone?.trim() || null;
    }

    if (dto.gender !== undefined) {
      user.gender =
        dto.gender?.trim() || null;
    }

    const updated =
      await this.userRepository.save(user);

    return {
      message:
        'User information updated successfully',
      user: this.toPublicUser(updated),
    };
  }

  // =========================================
  // CHANGE ROLE + REVOKE SESSIONS
  // =========================================

  async updateRole(
    id: string,
    dto: UpdateUserRoleDto,
  ) {
    return this.userRepository.manager.transaction(
      async (manager) => {
        const user =
          await this.getLockedUserOrFail(
            manager,
            id,
          );

        this.assertManageable(user);

        if (
          dto.role !== SystemRole.ADMIN &&
          dto.role !== SystemRole.STAFF
        ) {
          throw new BadRequestException(
            'Role must be ADMIN or STAFF',
          );
        }

        if (
          user.role?.name === dto.role
        ) {
          throw new ConflictException(
            'User already has this role',
          );
        }

        const role =
          await manager.findOne(
            Role,
            {
              where: {
                name: dto.role,
              },
            },
          );

        if (!role) {
          throw new NotFoundException(
            'Requested role does not exist',
          );
        }

        user.role = role;

        const updated =
          await manager.save(
            User,
            user,
          );

        // Invalidate current login sessions
        // when permissions change.
        const revokedSessions =
          await this.revokeAllUserSessions(
            manager,
            user.id,
          );

        return {
          message:
            'User role updated successfully. Existing sessions revoked.',
          user: this.toPublicUser(updated),
          revokedSessions,
        };
      },
    );
  }

  // =========================================
  // ACTIVATE / DEACTIVATE + REVOKE
  // =========================================

  async updateStatus(
    id: string,
    isActive: boolean,
  ) {
    return this.userRepository.manager.transaction(
      async (manager) => {
        const user =
          await this.getLockedUserOrFail(
            manager,
            id,
          );

        this.assertManageable(user);

        const statusChanged =
          user.isActive !== isActive;

        if (statusChanged) {
          user.isActive = isActive;

          await manager.save(
            User,
            user,
          );
        }

        // Revoke sessions when deactivating.
        // Also clear any remaining sessions
        // if the account was already inactive.
        let revokedSessions = 0;

        if (!isActive) {
          revokedSessions =
            await this.revokeAllUserSessions(
              manager,
              user.id,
            );
        }

        return {
          message: isActive
            ? statusChanged
              ? 'User account activated successfully'
              : 'User is already active'
            : statusChanged
              ? 'User account deactivated. Existing sessions revoked.'
              : 'User is already inactive. Existing sessions cleared.',

          user: this.toPublicUser(user),
          revokedSessions,
        };
      },
    );
  }

  // =========================================
  // SOFT DELETE = DEACTIVATE
  // =========================================

  async remove(id: string) {
    const result =
      await this.updateStatus(
        id,
        false,
      );

    return {
      message:
        'User account deactivated. Database record preserved.',
      user: result.user,
      revokedSessions:
        result.revokedSessions,
    };
  }
}
