import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

import { CourseEnrollment } from '../../course/entities/course-enrollment.entity';

import { AcademicAssessmentResult } from './academic-assessment-result.entity';

// =====================================
// FINAL RESULT STATUS
// =====================================

export enum CourseFinalResultStatus {
  PASSED = 'PASSED',
  FAILED = 'FAILED',
}

// =====================================
// COURSE FINAL RESULT ENTITY
// =====================================

@Entity('course_final_results')
@Unique(
  'UQ_course_final_result_enrollment_attempt',
  ['enrollment', 'attemptNumber'],
)
@Unique(
  'UQ_course_final_result_assessment_result',
  ['assessmentResult'],
)
export class CourseFinalResult {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // =====================================
  // COURSE ENROLLMENT
  // =====================================

  @Index('IDX_course_final_result_enrollment')
  @ManyToOne(
    () => CourseEnrollment,
    {
      nullable: false,
      onDelete: 'RESTRICT',
    },
  )
  @JoinColumn({
    name: 'enrollment_id',
  })
  enrollment: CourseEnrollment;

  // =====================================
  // ORIGINAL ASSESSMENT RESULT
  // =====================================

  @ManyToOne(
    () => AcademicAssessmentResult,
    {
      nullable: false,
      onDelete: 'RESTRICT',
    },
  )
  @JoinColumn({
    name: 'assessment_result_id',
  })
  assessmentResult: AcademicAssessmentResult;

  // =====================================
  // EXAM ATTEMPT
  // =====================================

  @Column({
    type: 'integer',
    default: 1,
  })
  attemptNumber: number;

  // =====================================
  // TOTAL MARKS
  // =====================================

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  maxMarks: number;

  // =====================================
  // PASS MARKS
  // =====================================

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  passMarks: number;

  // =====================================
  // OBTAINED MARKS
  // =====================================

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  marksObtained: number;

  // =====================================
  // FINAL RESULT
  // =====================================

  @Column({
    type: 'enum',
    enum: CourseFinalResultStatus,
  })
  status: CourseFinalResultStatus;

  // =====================================
  // EXAMINATION DATE
  // =====================================

  @Column({
    type: 'date',
    nullable: true,
  })
  examDate: string | null;

  // =====================================
  // INSTRUCTOR FEEDBACK
  // =====================================

  @Column({
    type: 'text',
    nullable: true,
  })
  feedback: string | null;

  // =====================================
  // FINALIZED BY
  // =====================================

  @Column({
    type: 'uuid',
    nullable: true,
  })
  finalizedById: string | null;

  // =====================================
  // FINALIZED DATE & TIME
  // =====================================

  @CreateDateColumn({
    type: 'timestamptz',
  })
  finalizedAt: Date;
}