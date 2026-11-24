
import { Module } from '@nestjs/common';

import {
  TypeOrmModule,
} from '@nestjs/typeorm';

import {
  FinanceController,
} from './finance.controller';

import {
  FinanceService,
} from './finance.service';

import {
  StudentFeeAccount,
} from './entities/student-fee-account.entity';

import {
  StudentFeeTransaction,
} from './entities/student-fee-transaction.entity';

import {
  CourseEnrollment,
} from '../course/entities/course-enrollment.entity';

import {
  CourseBatch,
} from '../course/entities/course-batch.entity';

import {
  Student,
} from '../student/entities/student.entity';

// =====================================
// FINANCE MANAGEMENT MODULE
// =====================================

@Module({
  imports: [
    TypeOrmModule.forFeature([
      StudentFeeAccount,
      StudentFeeTransaction,
      CourseEnrollment,
      CourseBatch,
      Student,
    ]),
  ],

  controllers: [
    FinanceController,
  ],

  providers: [
    FinanceService,
  ],

  exports: [
    FinanceService,
  ],
})
export class FinanceModule {}
