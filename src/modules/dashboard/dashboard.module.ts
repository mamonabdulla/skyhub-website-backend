import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

// STUDENT
import { Student } from
  '../student/entities/student.entity';

// ADMISSION
import { AdmissionApplication } from
  '../admission/entities/admission-application.entity';

// COURSE
import { AcademyCourse } from
  '../course/entities/course.entity';

import { CourseBatch } from
  '../course/entities/course-batch.entity';

import { CourseEnrollment } from
  '../course/entities/course-enrollment.entity';

// ATTENDANCE
import { AttendanceSession } from
  '../attendance/entities/attendance-session.entity';

import { AttendanceRecord } from
  '../attendance/entities/attendance-record.entity';

// FINANCE
import { StudentFeeAccount } from
  '../finance/entities/student-fee-account.entity';

import { StudentFeeTransaction } from
  '../finance/entities/student-fee-transaction.entity';

// =====================================
// DASHBOARD MODULE
// =====================================

@Module({
  imports: [
    TypeOrmModule.forFeature([
      // STUDENT
      Student,

      // ADMISSION
      AdmissionApplication,

      // COURSE & BATCH
      AcademyCourse,
      CourseBatch,
      CourseEnrollment,

      // ATTENDANCE
      AttendanceSession,
      AttendanceRecord,

      // FINANCE
      StudentFeeAccount,
      StudentFeeTransaction,
    ]),
  ],

  controllers: [
    DashboardController,
  ],

  providers: [
    DashboardService,
  ],

  exports: [
    DashboardService,
  ],
})
export class DashboardModule {}