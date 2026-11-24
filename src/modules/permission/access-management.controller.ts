
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';

import { Roles } from '../../common/decorators/roles.decorator';
import { SystemRole } from './entities/role.entity';

import {
  AccessManagementService,
} from './access-management.service';

import {
  AssignDepartmentDto,
  AssignPermissionsDto,
  CreateDepartmentDto,
  UpdateDepartmentDto,
} from './dto/access-management.dto';

@Roles(SystemRole.SUPER_ADMIN)
@Controller('access-management')
export class AccessManagementController {
  constructor(
    private readonly service: AccessManagementService,
  ) {}

  // Department List
  @Get('departments')
  findDepartments() {
    return this.service.findDepartments();
  }

  // Create Department
  @Post('departments')
  createDepartment(
    @Body() dto: CreateDepartmentDto,
  ) {
    return this.service.createDepartment(dto);
  }

  // Edit / Activate / Deactivate Department
  @Patch('departments/:id')
  updateDepartment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDepartmentDto,
  ) {
    return this.service.updateDepartment(id, dto);
  }

  // Set Department Permissions
  @Put('departments/:id/permissions')
  setDepartmentPermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignPermissionsDto,
  ) {
    return this.service.setDepartmentPermissions(
      id,
      dto,
    );
  }

  // Get User Access
  @Get('users/:userId')
  getUserAccess(
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.service.getUserAccess(userId);
  }

  // Assign User Department
  @Put('users/:userId/department')
  assignDepartment(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: AssignDepartmentDto,
  ) {
    return this.service.assignUserDepartment(
      userId,
      dto.departmentId,
    );
  }

  // Set Individual User Permissions
  @Put('users/:userId/permissions')
  setUserPermissions(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: AssignPermissionsDto,
  ) {
    return this.service.setUserPermissions(
      userId,
      dto,
    );
  }

  // Get Roles & Their Permissions
  @Get('roles')
  getRoles() {
    return this.service.getRolesWithPermissions();
  }

  // Set ADMIN / STAFF Role Permissions
  @Put('roles/:role/permissions')
  setRolePermissions(
    @Param('role') role: string,
    @Body() dto: AssignPermissionsDto,
  ) {
    return this.service.setRolePermissions(
      role,
      dto,
    );
  }

  // Existing Permission Catalog
  @Get('permissions')
  getPermissions() {
    return this.service.getPermissionCatalog();
  }
}
