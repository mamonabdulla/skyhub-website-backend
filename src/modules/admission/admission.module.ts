
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AdmissionController } from './admission.controller';
import { AdmissionService } from './admission.service';

import { AdmissionApplication } from './entities/admission-application.entity';

import { Student } from '../student/entities/student.entity';
import { StudentActivity } from '../student/entities/student-activity.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AdmissionApplication,
      Student,
      StudentActivity,
    ]),
  ],

  controllers: [
    AdmissionController,
  ],

  providers: [
    AdmissionService,
  ],

  exports: [
    AdmissionService,
  ],
})
export class AdmissionModule {}
