
import {
  Body,
  Controller,
  Get,
  Post,
} from '@nestjs/common';

import { PermissionService } from './permission.service';

import { CreatePermissionGroupDto } from './dto/create-permission-group.dto';
import { CreatePermissionDto } from './dto/create-permission.dto';

import { Roles } from '../../common/decorators/roles.decorator';
import { SystemRole } from './entities/role.entity';

// Only SUPER_ADMIN can access Permission Management APIs.
@Roles(SystemRole.SUPER_ADMIN)
@Controller('permission')
export class PermissionController {

  constructor(
    private readonly permissionService: PermissionService,
  ) {}

  @Post('groups')
  createGroup(
    @Body()
    createPermissionGroupDto: CreatePermissionGroupDto,
  ) {
    return this.permissionService.createGroup(
      createPermissionGroupDto,
    );
  }

  @Post()
  createPermission(
    @Body()
    createPermissionDto: CreatePermissionDto,
  ) {
    return this.permissionService.createPermission(
      createPermissionDto,
    );
  }

  @Get('groups')
  findAllGroups() {
    return this.permissionService.findAllGroups();
  }

  @Get()
  findAllPermissions() {
    return this.permissionService.findAllPermissions();
  }


}
