
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Student } from './entities/student.entity';
import { StudentEducation } from './entities/student-education.entity';
import { StudentDocument } from './entities/student-document.entity';
import { StudentActivity } from './entities/student-activity.entity';

import { AdmissionApplication } from '../admission/entities/admission-application.entity';

import { StudentController } from './student.controller';
import { StudentService } from './student.service';

import { StudentDocumentController } from './student-document.controller';
import { StudentDocumentService } from './student-document.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Student,
      StudentEducation,
      StudentDocument,
      StudentActivity,
      AdmissionApplication,
    ]),
  ],

  controllers: [
    StudentController,
    StudentDocumentController,
  ],

  providers: [
    StudentService,
    StudentDocumentService,
  ],

  exports: [
    StudentService,
    StudentDocumentService,
  ],
})
export class StudentModule {}
