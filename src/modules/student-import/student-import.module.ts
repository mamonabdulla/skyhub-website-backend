import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// ========================================
// DATABASE ENTITIES
// ========================================

import { StudentImportHistory } from './entities/student-import-history.entity';

import { Student } from '../student/entities/student.entity';

import { StudentEducation } from '../student/entities/student-education.entity';

import { StudentActivity } from '../student/entities/student-activity.entity';

import { AdmissionApplication } from '../admission/entities/admission-application.entity';

import { AcademyCourse } from '../course/entities/course.entity';

import { CourseBatch } from '../course/entities/course-batch.entity';

import { CourseEnrollment } from '../course/entities/course-enrollment.entity';

import { CourseEnrollmentEvent } from '../course/entities/course-enrollment-event.entity';

import { User } from '../user/entities/user.entity';

// ========================================
// CONTROLLER
// ========================================

import { StudentImportController } from './student-import.controller';

// ========================================
// SERVICES
// ========================================

import { StudentImportService } from './student-import.service';

import { StudentImportHistoryService } from './student-import-history.service';

// ========================================
// SECURITY GUARDS & INTERCEPTORS
// ========================================

import { StudentImportThrottlerGuard } from './guards/student-import-throttler.guard';

import { StudentImportConcurrencyInterceptor } from './interceptors/student-import-concurrency.interceptor';

// ========================================
// STUDENT IMPORT MODULE
// ========================================

@Module({
  imports: [
    TypeOrmModule.forFeature([
      StudentImportHistory,
      Student,
      StudentEducation,
      StudentActivity,
      AdmissionApplication,
      AcademyCourse,
      CourseBatch,
      CourseEnrollment,
      CourseEnrollmentEvent,
      User,
    ]),
  ],

  controllers: [
    StudentImportController,
  ],

  providers: [
    StudentImportService,
    StudentImportHistoryService,
    StudentImportThrottlerGuard,
    StudentImportConcurrencyInterceptor,
  ],
})
export class StudentImportModule {}