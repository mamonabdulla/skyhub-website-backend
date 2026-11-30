import { Module } from '@nestjs/common';

import { TypeOrmModule } from '@nestjs/typeorm';

// EXISTING ENTITIES

import { Student } from '../student/entities/student.entity';

import { StudentActivity } from '../student/entities/student-activity.entity';

import { User } from '../user/entities/user.entity';

import { CourseEnrollment } from '../course/entities/course-enrollment.entity';

import { CourseFinalResult } from '../academic/entities/course-final-result.entity';

// LIFECYCLE ENTITIES

import { StudentCertificate } from './entities/student-certificate.entity';

import { StudentEmployment } from './entities/student-employment.entity';

import { StudentBusiness } from './entities/student-business.entity';

import { StudentBusinessSupport } from './entities/student-business-support.entity';

import { StudentFollowUp } from './entities/student-follow-up.entity';

// CONTROLLER & SERVICE

import { StudentLifecycleController } from './student-lifecycle.controller';

import { StudentLifecycleService } from './student-lifecycle.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      // EXISTING ENTITIES

      Student,

      StudentActivity,

      User,

      CourseEnrollment,

      CourseFinalResult,

      // NEW LIFECYCLE ENTITIES

      StudentCertificate,

      StudentEmployment,

      StudentBusiness,

      StudentBusinessSupport,

      StudentFollowUp,
    ]),
  ],

  controllers: [
    StudentLifecycleController,
  ],

  providers: [
    StudentLifecycleService,
  ],

  exports: [
    StudentLifecycleService,
  ],
})
export class StudentLifecycleModule {}