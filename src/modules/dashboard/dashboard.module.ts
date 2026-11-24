import { Module } from '@nestjs/common';

import { TypeOrmModule } from '@nestjs/typeorm';

import { DashboardController } from
  './dashboard.controller';

import { DashboardService } from
  './dashboard.service';

import { Student } from
  '../student/entities/student.entity';

import { AdmissionApplication } from
  '../admission/entities/admission-application.entity';

import { CourseBatch } from
  '../course/entities/course-batch.entity';

import { AttendanceSession } from
  '../attendance/entities/attendance-session.entity';

// =====================================
// DASHBOARD MODULE
// =====================================

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Student,

      AdmissionApplication,

      CourseBatch,

      AttendanceSession,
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