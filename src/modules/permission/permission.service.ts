import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Permission } from './entities/permission.entity';
import { PermissionGroup } from './entities/permission-group.entity';

import { CreatePermissionGroupDto } from './dto/create-permission-group.dto';
import { CreatePermissionDto } from './dto/create-permission.dto';


@Injectable()
export class PermissionService {

  constructor(

    @InjectRepository(PermissionGroup)
    private readonly permissionGroupRepository:
      Repository<PermissionGroup>,


    @InjectRepository(Permission)
    private readonly permissionRepository:
      Repository<Permission>,

  ) {}



  async createGroup(
    createPermissionGroupDto: CreatePermissionGroupDto,
  ) {

    const group =
      this.permissionGroupRepository.create(
        createPermissionGroupDto,
      );


    return this.permissionGroupRepository.save(
      group,
    );
  }




  async createPermission(
    createPermissionDto: CreatePermissionDto,
  ) {

    const {
      groupId,
      ...permissionData
    } = createPermissionDto;


    const group =
      await this.permissionGroupRepository.findOne({
        where: {
          id: groupId,
        },
      });


    if (!group) {
      return {
        message: 'Permission group not found',
      };
    }


    const permission =
      this.permissionRepository.create({
        ...permissionData,
        group,
      });


    return this.permissionRepository.save(
      permission,
    );
  }




  async findAllGroups() {

    return this.permissionGroupRepository.find({
      relations: {
        permissions: true,
      },
    });

  }




  async findAllPermissions() {

    return this.permissionRepository.find({
      relations: {
        group: true,
      },
    });

  }

}