import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  Req,
  ParseUUIDPipe,
} from '@nestjs/common';

import {
  ApiTags,
  ApiBearerAuth,
} from '@nestjs/swagger';

import { Roles } from '../../common/decorators/roles.decorator';
import { SystemRole } from '../permission/entities/role.entity';

import { StudentLifecycleService } from './student-lifecycle.service';

import {
  IssueCertificateDto,
  RevokeCertificateDto,
} from './dto/certificate.dto';

import {
  CreateEmploymentDto,
  UpdateEmploymentDto,
  EndEmploymentDto,
} from './dto/employment.dto';

import {
  CreateBusinessDto,
  UpdateBusinessDto,
  UpdateBusinessStatusDto,
  CreateBusinessSupportDto,
  UpdateBusinessSupportDto,
  UpdateBusinessSupportStatusDto,
} from './dto/business.dto';

import {
  CreateFollowUpDto,
  UpdateFollowUpDto,
  CompleteFollowUpDto,
  CancelFollowUpDto,
} from './dto/follow-up.dto';

import {
  CertificateQueryDto,
  CertificateEligibilityQueryDto,
  EmploymentQueryDto,
  BusinessQueryDto,
  BusinessSupportQueryDto,
  FollowUpQueryDto,
} from './dto/lifecycle-query.dto';

@ApiTags('Student Lifecycle')
@ApiBearerAuth()
@Roles(SystemRole.SUPER_ADMIN, SystemRole.ADMIN)
@Controller('student-lifecycle')
export class StudentLifecycleController {
  constructor(
    private readonly lifecycleService:
      StudentLifecycleService,
  ) {}

  // =====================================
  // DASHBOARD & ANALYTICS
  // =====================================

  @Get('dashboard/summary')
  getDashboardSummary() {
    return this.lifecycleService
      .getDashboardSummary();
  }

  @Get('dashboard/follow-up-alerts')
  getFollowUpAlerts(
    @Query() query: FollowUpQueryDto,
  ) {
    return this.lifecycleService
      .getFollowUpAlerts(query);
  }

  // =====================================
  // COMPLETE STUDENT LIFECYCLE PROFILE
  // =====================================

  @Get('students/:studentId/profile')
  getStudentLifecycle(
    @Param('studentId', ParseUUIDPipe)
    studentId: string,
  ) {
    return this.lifecycleService
      .getStudentLifecycle(studentId);
  }

  // =====================================
  // CERTIFICATE MANAGEMENT
  // =====================================

  @Get('certificates/eligible')
  findEligibleEnrollments(
    @Query()
    query: CertificateEligibilityQueryDto,
  ) {
    return this.lifecycleService
      .findEligibleEnrollments(query);
  }

  @Get('certificates/eligibility/:enrollmentId')
  getCertificateEligibility(
    @Param('enrollmentId', ParseUUIDPipe)
    enrollmentId: string,
  ) {
    return this.lifecycleService
      .getCertificateEligibility(enrollmentId);
  }

  @Get('certificates')
  findCertificates(
    @Query() query: CertificateQueryDto,
  ) {
    return this.lifecycleService
      .findCertificates(query);
  }

  @Get('certificates/:id')
  findCertificate(
    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.lifecycleService
      .findCertificate(id);
  }

  @Post('certificates/issue')
  issueCertificate(
    @Body() dto: IssueCertificateDto,
    @Req() request: any,
  ) {
    return this.lifecycleService
      .issueCertificate(
        dto,
        request.user.id,
      );
  }

  @Patch('certificates/:id/revoke')
  revokeCertificate(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body() dto: RevokeCertificateDto,

    @Req() request: any,
  ) {
    return this.lifecycleService
      .revokeCertificate(
        id,
        dto,
        request.user.id,
      );
  }

  @Get('students/:studentId/certificates')
  getStudentCertificateHistory(
    @Param('studentId', ParseUUIDPipe)
    studentId: string,
  ) {
    return this.lifecycleService
      .getStudentCertificateHistory(studentId);
  }

  // =====================================
  // EMPLOYMENT MANAGEMENT
  // =====================================

  @Get('employments')
  findEmployments(
    @Query() query: EmploymentQueryDto,
  ) {
    return this.lifecycleService
      .findEmployments(query);
  }

  @Get('employments/:id')
  findEmployment(
    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.lifecycleService
      .findEmployment(id);
  }

  @Get('students/:studentId/employments')
  getStudentEmploymentHistory(
    @Param('studentId', ParseUUIDPipe)
    studentId: string,
  ) {
    return this.lifecycleService
      .getStudentEmploymentHistory(studentId);
  }

  @Post('students/:studentId/employments')
  createEmployment(
    @Param('studentId', ParseUUIDPipe)
    studentId: string,

    @Body() dto: CreateEmploymentDto,

    @Req() request: any,
  ) {
    return this.lifecycleService
      .createEmployment(
        studentId,
        dto,
        request.user.id,
      );
  }

  @Patch('employments/:id')
  updateEmployment(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body() dto: UpdateEmploymentDto,

    @Req() request: any,
  ) {
    return this.lifecycleService
      .updateEmployment(
        id,
        dto,
        request.user.id,
      );
  }

  @Patch('employments/:id/end')
  endEmployment(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body() dto: EndEmploymentDto,

    @Req() request: any,
  ) {
    return this.lifecycleService
      .endEmployment(
        id,
        dto,
        request.user.id,
      );
  }

  // =====================================
  // BUSINESS MANAGEMENT
  // =====================================

  @Get('businesses')
  findBusinesses(
    @Query() query: BusinessQueryDto,
  ) {
    return this.lifecycleService
      .findBusinesses(query);
  }

  @Get('businesses/:id')
  findBusiness(
    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.lifecycleService
      .findBusiness(id);
  }

  @Get('students/:studentId/businesses')
  getStudentBusinessHistory(
    @Param('studentId', ParseUUIDPipe)
    studentId: string,
  ) {
    return this.lifecycleService
      .getStudentBusinessHistory(studentId);
  }

  @Post('students/:studentId/businesses')
  createBusiness(
    @Param('studentId', ParseUUIDPipe)
    studentId: string,

    @Body() dto: CreateBusinessDto,

    @Req() request: any,
  ) {
    return this.lifecycleService
      .createBusiness(
        studentId,
        dto,
        request.user.id,
      );
  }

  @Patch('businesses/:id')
  updateBusiness(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body() dto: UpdateBusinessDto,

    @Req() request: any,
  ) {
    return this.lifecycleService
      .updateBusiness(
        id,
        dto,
        request.user.id,
      );
  }

  @Patch('businesses/:id/status')
  updateBusinessStatus(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body() dto: UpdateBusinessStatusDto,

    @Req() request: any,
  ) {
    return this.lifecycleService
      .updateBusinessStatus(
        id,
        dto,
        request.user.id,
      );
  }

  // =====================================
  // BUSINESS SUPPORT MANAGEMENT
  // =====================================

  @Get('business-supports')
  findBusinessSupports(
    @Query()
    query: BusinessSupportQueryDto,
  ) {
    return this.lifecycleService
      .findBusinessSupports(query);
  }

  @Get('business-supports/:id')
  findBusinessSupport(
    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.lifecycleService
      .findBusinessSupport(id);
  }

  @Post('businesses/:businessId/supports')
  createBusinessSupport(
    @Param('businessId', ParseUUIDPipe)
    businessId: string,

    @Body() dto: CreateBusinessSupportDto,

    @Req() request: any,
  ) {
    return this.lifecycleService
      .createBusinessSupport(
        businessId,
        dto,
        request.user.id,
      );
  }

  @Patch('business-supports/:id')
  updateBusinessSupport(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body() dto: UpdateBusinessSupportDto,

    @Req() request: any,
  ) {
    return this.lifecycleService
      .updateBusinessSupport(
        id,
        dto,
        request.user.id,
      );
  }

  @Patch('business-supports/:id/status')
  updateBusinessSupportStatus(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body() dto: UpdateBusinessSupportStatusDto,

    @Req() request: any,
  ) {
    return this.lifecycleService
      .updateBusinessSupportStatus(
        id,
        dto,
        request.user.id,
      );
  }

  // =====================================
  // STUDENT FOLLOW-UP MANAGEMENT
  // =====================================

  @Get('follow-ups')
  findFollowUps(
    @Query() query: FollowUpQueryDto,
  ) {
    return this.lifecycleService
      .findFollowUps(query);
  }

  @Get('follow-ups/:id')
  findFollowUp(
    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.lifecycleService
      .findFollowUp(id);
  }

  @Get('students/:studentId/follow-ups')
  getStudentFollowUpHistory(
    @Param('studentId', ParseUUIDPipe)
    studentId: string,
  ) {
    return this.lifecycleService
      .getStudentFollowUpHistory(studentId);
  }

  @Post('students/:studentId/follow-ups')
  createFollowUp(
    @Param('studentId', ParseUUIDPipe)
    studentId: string,

    @Body() dto: CreateFollowUpDto,

    @Req() request: any,
  ) {
    return this.lifecycleService
      .createFollowUp(
        studentId,
        dto,
        request.user.id,
      );
  }

  @Patch('follow-ups/:id')
  updateFollowUp(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body() dto: UpdateFollowUpDto,

    @Req() request: any,
  ) {
    return this.lifecycleService
      .updateFollowUp(
        id,
        dto,
        request.user.id,
      );
  }

  @Patch('follow-ups/:id/complete')
  completeFollowUp(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body() dto: CompleteFollowUpDto,

    @Req() request: any,
  ) {
    return this.lifecycleService
      .completeFollowUp(
        id,
        dto,
        request.user.id,
      );
  }

  @Patch('follow-ups/:id/cancel')
  cancelFollowUp(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body() dto: CancelFollowUpDto,

    @Req() request: any,
  ) {
    return this.lifecycleService
      .cancelFollowUp(
        id,
        dto,
        request.user.id,
      );
  }
}