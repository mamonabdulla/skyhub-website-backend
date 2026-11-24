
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

import { CourseService } from './course.service';

import {
  BatchQueryDto,
  CreateBatchDto,
  CreateCourseDto,
  CreateEnrollmentDto,
  EnrollmentQueryDto,
  EnrollmentStatusDto,
  PaginationDto,
  TransferEnrollmentDto,
  UpdateBatchDto,
  UpdateCourseDto,
} from './dto/course-batch.dto';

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
@Controller('course-management')
export class CourseController {
  constructor(
    private readonly courseService: CourseService,
  ) {}

  // =====================================
  // COURSE MANAGEMENT
  // =====================================

  // GET ALL COURSES
  @Get('courses')
  listCourses(
    @Query() query: PaginationDto,
  ) {
    return this.courseService.listCourses(query);
  }

  // GET SINGLE COURSE
  @Get('courses/:id')
  getCourse(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.courseService.getCourse(id);
  }

  // CREATE COURSE
  @Post('courses')
  createCourse(
    @Body() dto: CreateCourseDto,
  ) {
    return this.courseService.createCourse(dto);
  }

  // UPDATE COURSE
  @Patch('courses/:id')
  updateCourse(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCourseDto,
  ) {
    return this.courseService.updateCourse(
      id,
      dto,
    );
  }

  // =====================================
  // BATCH MANAGEMENT
  // =====================================

  // GET ALL BATCHES
  @Get('batches')
  listBatches(
    @Query() query: BatchQueryDto,
  ) {
    return this.courseService.listBatches(query);
  }

  // GET SINGLE BATCH
  @Get('batches/:id')
  getBatch(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.courseService.getBatch(id);
  }

  // CREATE BATCH
  @Post('batches')
  createBatch(
    @Body() dto: CreateBatchDto,
  ) {
    return this.courseService.createBatch(dto);
  }

  // UPDATE BATCH
  @Patch('batches/:id')
  updateBatch(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBatchDto,
  ) {
    return this.courseService.updateBatch(
      id,
      dto,
    );
  }

  // =====================================
  // STUDENT ENROLLMENT MANAGEMENT
  // =====================================

  // GET ALL ENROLLMENTS
  @Get('enrollments')
  listEnrollments(
    @Query() query: EnrollmentQueryDto,
  ) {
    return this.courseService.listEnrollments(
      query,
    );
  }

  // GET ENROLLMENT HISTORY
  @Get('enrollments/:id/history')
  enrollmentHistory(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.courseService.enrollmentHistory(
      id,
    );
  }

  // GET SINGLE ENROLLMENT
  @Get('enrollments/:id')
  getEnrollment(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.courseService.getEnrollment(id);
  }

  // ENROLL STUDENT IN A BATCH
  @Post('enrollments')
  createEnrollment(
    @Body() dto: CreateEnrollmentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.courseService.createEnrollment(
      dto,
      request.user.id,
    );
  }

  // CHANGE ENROLLMENT STATUS
  @Patch('enrollments/:id/status')
  updateEnrollmentStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EnrollmentStatusDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.courseService.updateEnrollmentStatus(
      id,
      dto,
      request.user.id,
    );
  }

  // TRANSFER STUDENT TO ANOTHER BATCH
  @Post('enrollments/:id/transfer')
  transferEnrollment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferEnrollmentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.courseService.transferEnrollment(
      id,
      dto,
      request.user.id,
    );
  }
}
