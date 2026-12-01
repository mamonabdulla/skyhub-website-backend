import { Module } from '@nestjs/common';

import { TypeOrmModule } from '@nestjs/typeorm';

// =====================================
// EXISTING ENTITY
// =====================================

import { Student } from '../student/entities/student.entity';

// =====================================
// EXISTING MODULES
// =====================================

import { StudentModule } from '../student/student.module';

import { CourseModule } from '../course/course.module';

import { AttendanceModule } from '../attendance/attendance.module';

import { AcademicModule } from '../academic/academic.module';

import { FinanceModule } from '../finance/finance.module';

import { StudentLifecycleModule } from '../student-lifecycle/student-lifecycle.module';

// =====================================
// STUDENT PROFILE CONTROLLER & SERVICE
// =====================================

import { StudentProfileController } from './student-profile.controller';

import { StudentProfileService } from './student-profile.service';

// =====================================
// STUDENT 360 PROFILE MODULE
// =====================================

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Student,
    ]),

    StudentModule,

    CourseModule,

    AttendanceModule,

    AcademicModule,

    FinanceModule,

    StudentLifecycleModule,
  ],

  controllers: [
    StudentProfileController,
  ],

  providers: [
    StudentProfileService,
  ],

  exports: [
    StudentProfileService,
  ],
})
export class StudentProfileModule {}