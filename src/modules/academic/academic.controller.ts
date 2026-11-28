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

import { AcademicService } from './academic.service';

import {
  AcademicAssessmentQueryDto,
  CreateAcademicAssessmentDto,
  SaveAcademicResultsDto,
  StudentAcademicReportQueryDto,
  UpdateAcademicAssessmentDto,
} from './dto/academic.dto';

import { Roles } from '../../common/decorators/roles.decorator';

import { SystemRole } from '../permission/entities/role.entity';

// =====================================
// AUTHENTICATED REQUEST TYPE
// =====================================

type AuthenticatedRequest = {
  user: {
    id: string;
    email: string;
    role: string;
  };
};

// =====================================
// ACADEMIC MANAGEMENT CONTROLLER
// =====================================

@Roles(SystemRole.SUPER_ADMIN, SystemRole.ADMIN)
@Controller('academic')
export class AcademicController {
  constructor(
    private readonly academicService: AcademicService,
  ) {}

  // =====================================
  // CREATE ASSESSMENT
  // POST /academic/assessments
  // =====================================

  @Post('assessments')
  createAssessment(
    @Body()
    dto: CreateAcademicAssessmentDto,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.academicService.createAssessment(
      dto,
      request.user.id,
    );
  }

  // =====================================
  // LIST ASSESSMENTS
  // GET /academic/assessments
  // =====================================

  @Get('assessments')
  listAssessments(
    @Query()
    query: AcademicAssessmentQueryDto,
  ) {
    return this.academicService.listAssessments(
      query,
    );
  }

  // =====================================
  // ASSESSMENT STUDENT ROSTER
  // GET /academic/assessments/:id/roster
  // =====================================

  @Get('assessments/:id/roster')
  getAssessmentRoster(
    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.academicService.getAssessmentRoster(
      id,
    );
  }

  // =====================================
  // SAVE / UPDATE STUDENT MARKS
  // POST /academic/assessments/:id/results
  // =====================================

  @Post('assessments/:id/results')
  saveResults(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body()
    dto: SaveAcademicResultsDto,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.academicService.saveResults(
      id,
      dto,
      request.user.id,
    );
  }

  // =====================================
  // GET SINGLE ASSESSMENT
  // GET /academic/assessments/:id
  // =====================================

  @Get('assessments/:id')
  getAssessment(
    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.academicService.getAssessment(
      id,
    );
  }

  // =====================================
  // UPDATE / PUBLISH / CLOSE ASSESSMENT
  // PATCH /academic/assessments/:id
  // =====================================

  @Patch('assessments/:id')
  updateAssessment(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body()
    dto: UpdateAcademicAssessmentDto,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.academicService.updateAssessment(
      id,
      dto,
      request.user.id,
    );
  }

  // =====================================
  // COURSE FINAL RESULT HISTORY
  // GET /academic/enrollments/:id/final-results
  // =====================================

  @Get('enrollments/:id/final-results')
  getFinalResultHistory(
    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.academicService.getFinalResultHistory(
      id,
    );
  }

  // =====================================
  // STUDENT ACADEMIC REPORT
  // GET /academic/students/:id/report
  // =====================================

  @Get('students/:id/report')
  getStudentReport(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Query()
    query: StudentAcademicReportQueryDto,
  ) {
    return this.academicService.getStudentReport(
      id,
      query,
    );
  }

  // =====================================
  // BATCH ACADEMIC REPORT
  // GET /academic/batches/:id/report
  // =====================================

  @Get('batches/:id/report')
  getBatchReport(
    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.academicService.getBatchReport(
      id,
    );
  }
}