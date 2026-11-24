

import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';


import { ApiBearerAuth } from '@nestjs/swagger';

import { UserService } from './user.service';

import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { UserQueryDto } from './dto/user-query.dto';

import { Roles } from '../../common/decorators/roles.decorator';

import {
  SystemRole,
} from '../permission/entities/role.entity';

@ApiBearerAuth()
@Controller('users')
@Roles(SystemRole.SUPER_ADMIN)
export class UserController {
  constructor(
    private readonly userService: UserService,
  ) {}

  // GET /users
  @Get()
  findAll(@Query() query: UserQueryDto) {
    return this.userService.findAll(query);
  }

  // GET /users/:id
  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.userService.findOne(id);
  }

  // PATCH /users/:id
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.userService.update(id, dto);
  }

  // PATCH /users/:id/role
  @Patch(':id/role')
  updateRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserRoleDto,
  ) {
    return this.userService.updateRole(id, dto);
  }

  // PATCH /users/:id/status
  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('isActive') isActive: boolean,
  ) {
    if (typeof isActive !== 'boolean') {
      throw new BadRequestException(
        'isActive must be a boolean',
      );
    }

    return this.userService.updateStatus(
      id,
      isActive,
    );
  }

  // DELETE /users/:id
  // Soft deletion: deactivates, does not remove record
  @Delete(':id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.userService.remove(id);
  }
}
