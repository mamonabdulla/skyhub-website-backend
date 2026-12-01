import {
  Controller,
  Get,
  Query,
  Param,
  ParseUUIDPipe,
  Header,
} from '@nestjs/common';

import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
} from '@nestjs/swagger';

// =====================================
// AUTHORIZATION
// =====================================

import { Roles } from '../../common/decorators/roles.decorator';

import { SystemRole } from '../permission/entities/role.entity';

// =====================================
// SERVICE & DTO
// =====================================

import { StudentProfileService } from './student-profile.service';

import { StudentProfileQueryDto } from './dto/student-profile-query.dto';

// =====================================
// STUDENT 360 PROFILE CONTROLLER
// =====================================

@ApiTags('Student 360 Profile')
@ApiBearerAuth()
@Roles(SystemRole.SUPER_ADMIN, SystemRole.ADMIN)
@Controller('student-profile')
export class StudentProfileController {
  constructor(
    private readonly studentProfileService:
      StudentProfileService,
  ) {}

  // =====================================
  // SEARCH STUDENTS
  // =====================================

  @Get('search')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary:
      'Search students by name, ID, phone or email',
  })
  searchStudents(
    @Query() query: StudentProfileQueryDto,
  ) {
    return this.studentProfileService
      .searchStudents(query);
  }

  // =====================================
  // COMPLETE STUDENT 360 PROFILE
  // =====================================

  @Get(':studentId')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary:
      'Get complete student profile and lifecycle information',
  })
  getCompleteProfile(
    @Param('studentId', ParseUUIDPipe)
    studentId: string,
  ) {
    return this.studentProfileService
      .getCompleteProfile(studentId);
  }
}