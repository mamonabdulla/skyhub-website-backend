
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CourseController } from './course.controller';
import { CourseService } from './course.service';

import { AcademyCourse } from './entities/course.entity';
import { CourseBatch } from './entities/course-batch.entity';
import { CourseEnrollment } from './entities/course-enrollment.entity';
import { CourseEnrollmentEvent } from './entities/course-enrollment-event.entity';

import { Student } from '../student/entities/student.entity';
import { StudentActivity } from '../student/entities/student-activity.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AcademyCourse,
      CourseBatch,
      CourseEnrollment,
      CourseEnrollmentEvent,
      Student,
      StudentActivity,
    ]),
  ],

  controllers: [
    CourseController,
  ],

  providers: [
    CourseService,
  ],

  exports: [
    CourseService,
  ],
})
export class CourseModule {}
