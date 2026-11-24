
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PermissionController } from './permission.controller';
import { PermissionService } from './permission.service';

import { AccessManagementController } from './access-management.controller';
import { AccessManagementService } from './access-management.service';
import { PermissionAccessService } from './permission-access.service';

import { Permission } from './entities/permission.entity';
import { PermissionGroup } from './entities/permission-group.entity';
import { Role } from './entities/role.entity';
import { Department } from './entities/department.entity';
import { UserAccess } from './entities/user-access.entity';

import { User } from '../user/entities/user.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Permission,
      PermissionGroup,
      Role,
      Department,
      UserAccess,
      User,
    ]),
  ],

  controllers: [
    PermissionController,
    AccessManagementController,
  ],

  providers: [
    PermissionService,
    AccessManagementService,
    PermissionAccessService,
  ],

  exports: [
    PermissionService,
    AccessManagementService,
    PermissionAccessService,
  ],
})
export class PermissionModule {}
