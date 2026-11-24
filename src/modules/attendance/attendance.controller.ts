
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

import { AttendanceService } from './attendance.service';

import {
  AttendanceSessionQueryDto,
  CreateAttendanceSessionDto,
  MarkAttendanceDto,
  StudentAttendanceQueryDto,
  UpdateAttendanceSessionDto,
} from './dto/attendance.dto';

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
// ATTENDANCE CONTROLLER
// =====================================

@Roles(SystemRole.SUPER_ADMIN, SystemRole.ADMIN)
@Controller('attendance')
export class AttendanceController {
  constructor(
    private readonly attendanceService: AttendanceService,
  ) {}

  // =====================================
  // CREATE CLASS SESSION
  // POST /attendance/sessions
  // =====================================

  @Post('sessions')
  createSession(
    @Body() dto: CreateAttendanceSessionDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.createSession(
      dto,
      request.user.id,
    );
  }

  // =====================================
  // GET ALL CLASS SESSIONS
  // GET /attendance/sessions
  // =====================================

  @Get('sessions')
  listSessions(
    @Query() query: AttendanceSessionQueryDto,
  ) {
    return this.attendanceService.listSessions(
      query,
    );
  }

  // =====================================
  // GET CLASS SESSION STUDENT ROSTER
  // GET /attendance/sessions/:id/roster
  // =====================================

  @Get('sessions/:id/roster')
  getRoster(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.attendanceService.getRoster(
      id,
    );
  }

  // =====================================
  // MARK / UPDATE STUDENT ATTENDANCE
  // POST /attendance/sessions/:id/mark
  // =====================================

  @Post('sessions/:id/mark')
  markAttendance(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MarkAttendanceDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.markAttendance(
      id,
      dto,
      request.user.id,
    );
  }

  // =====================================
  // GET SINGLE CLASS SESSION
  // GET /attendance/sessions/:id
  // =====================================

  @Get('sessions/:id')
  getSession(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.attendanceService.getSession(
      id,
    );
  }

  // =====================================
  // UPDATE CLASS SESSION
  // PATCH /attendance/sessions/:id
  // =====================================

  @Patch('sessions/:id')
  updateSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAttendanceSessionDto,
  ) {
    return this.attendanceService.updateSession(
      id,
      dto,
    );
  }

  // =====================================
  // STUDENT ATTENDANCE REPORT
  // GET /attendance/students/:id/report
  // =====================================

  @Get('students/:id/report')
  getStudentReport(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: StudentAttendanceQueryDto,
  ) {
    return this.attendanceService.getStudentReport(
      id,
      query,
    );
  }

  // =====================================
  // BATCH ATTENDANCE REPORT
  // GET /attendance/batches/:id/report
  // =====================================

  @Get('batches/:id/report')
  getBatchReport(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.attendanceService.getBatchReport(
      id,
    );
  }
}
