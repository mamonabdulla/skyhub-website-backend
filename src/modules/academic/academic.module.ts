import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AcademicController } from './academic.controller';
import { AcademicService } from './academic.service';

import { AcademicAssessment } from './entities/academic-assessment.entity';

import { AcademicAssessmentResult } from './entities/academic-assessment-result.entity';

import { CourseFinalResult } from './entities/course-final-result.entity';

import { CourseBatch } from '../course/entities/course-batch.entity';

import { CourseEnrollment } from '../course/entities/course-enrollment.entity';

import { Student } from '../student/entities/student.entity';

// =====================================
// ACADEMIC MANAGEMENT MODULE
// =====================================

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AcademicAssessment,
      AcademicAssessmentResult,
      CourseFinalResult,
      CourseBatch,
      CourseEnrollment,
      Student,
    ]),
  ],

  controllers: [
    AcademicController,
  ],

  providers: [
    AcademicService,
  ],

  exports: [
    AcademicService,
  ],
})
export class AcademicModule {}