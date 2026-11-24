
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import { StudentService } from './student.service';

import { StudentQueryDto } from './dto/student-query.dto';
import { UpdateStudentDto } from './dto/update-student.dto';

import {
  CreateStudentEducationDto,
  UpdateStudentEducationDto,
} from './dto/student-education.dto';

import { Roles } from '../../common/decorators/roles.decorator';
import { SystemRole } from '../permission/entities/role.entity';

type AuthenticatedRequest = {
  user: {
    id: string;
    email: string;
    role: string;
  };
};

@Roles(SystemRole.SUPER_ADMIN, SystemRole.ADMIN)
@Controller('students')
export class StudentController {
  constructor(
    private readonly studentService: StudentService,
  ) {}

  // Student list
  @Get()
  findAll(@Query() query: StudentQueryDto) {
    return this.studentService.findAll(query);
  }

  // Activity timeline
  @Get(':id/activities')
  findActivities(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.studentService.findActivities(id);
  }

  // Educational records
  @Get(':id/educations')
  findEducations(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.studentService.findEducations(id);
  }

  // Add education
  @Post(':id/educations')
  createEducation(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateStudentEducationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.studentService.createEducation(
      id,
      dto,
      req.user.id,
    );
  }

  // Update education
  @Patch(':id/educations/:educationId')
  updateEducation(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('educationId', ParseUUIDPipe)
    educationId: string,
    @Body() dto: UpdateStudentEducationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.studentService.updateEducation(
      id,
      educationId,
      dto,
      req.user.id,
    );
  }

  // Delete education
  @Delete(':id/educations/:educationId')
  deleteEducation(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('educationId', ParseUUIDPipe)
    educationId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.studentService.deleteEducation(
      id,
      educationId,
      req.user.id,
    );
  }

  // Student complete profile
  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.studentService.findOne(id);
  }

  // Student profile update
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStudentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.studentService.update(
      id,
      dto,
      req.user.id,
    );
  }
}
