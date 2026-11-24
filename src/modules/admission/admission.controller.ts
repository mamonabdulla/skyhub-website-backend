
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import { AdmissionService } from './admission.service';

import { CreateAdmissionDto } from './dto/create-admission.dto';
import { ReviewAdmissionDto } from './dto/review-admission.dto';
import { AdmissionQueryDto } from './dto/admission-query.dto';

import { Roles } from '../../common/decorators/roles.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';

import { SystemRole } from '../permission/entities/role.entity';

type AuthenticatedRequest = {
  user: {
    id: string;
    email: string;
    role: string;
  };
};

@Roles(
  SystemRole.SUPER_ADMIN,
  SystemRole.ADMIN,
  SystemRole.STAFF,
)
@Controller('admissions')
export class AdmissionController {
  constructor(
    private readonly admissionService:
      AdmissionService,
  ) {}

  // Staff-assisted registration.
  @Post()
  @Permissions('admissions.create')
  create(
    @Body() dto: CreateAdmissionDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.admissionService.create(
      dto,
      request.user.id,
    );
  }

  // Search, filter and paginate applications.
  @Get()
  @Permissions('admissions.view')
  findAll(
    @Query() query: AdmissionQueryDto,
  ) {
    return this.admissionService.findAll(query);
  }

  // View a single application.
  @Get(':id')
  @Permissions('admissions.view')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.admissionService.findOne(id);
  }

  // Review or update application status.
  @Patch(':id/review')
  @Permissions('admissions.update')
  review(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewAdmissionDto,
  ) {
    return this.admissionService.review(
      id,
      dto,
    );
  }

  // Approval is more sensitive than review.
  // Only SUPER_ADMIN can approve in this phase.
  @Post(':id/approve')
  @Roles(SystemRole.SUPER_ADMIN)
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.admissionService.approve(
      id,
      request.user.id,
    );
  }
}
