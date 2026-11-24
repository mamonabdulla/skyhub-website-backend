
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

import { CourseEnrollment } from '../../course/entities/course-enrollment.entity';

import { AcademicAssessment } from './academic-assessment.entity';

// =====================================
// RESULT STATUS
// =====================================

export enum AcademicResultStatus {
  GRADED = 'GRADED',
  ABSENT = 'ABSENT',
  EXCUSED = 'EXCUSED',
}

// =====================================
// ACADEMIC ASSESSMENT RESULT
// =====================================

@Entity('academic_assessment_results')
@Unique(
  'UQ_academic_result_assessment_enrollment',
  ['assessment', 'enrollment'],
)
export class AcademicAssessmentResult {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // =====================================
  // ASSESSMENT RELATION
  // =====================================

  @Index('IDX_academic_result_assessment')
  @ManyToOne(
    () => AcademicAssessment,
    (assessment) => assessment.results,
    {
      nullable: false,
      onDelete: 'RESTRICT',
    },
  )
  @JoinColumn({
    name: 'assessment_id',
  })
  assessment: AcademicAssessment;

  // =====================================
  // STUDENT ENROLLMENT
  // =====================================

  @Index('IDX_academic_result_enrollment')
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
  // MARKS
  // =====================================

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: {
      to: (value: number | null) => value,
      from: (value: string | null) =>
        value === null ? null : Number(value),
    },
  })
  marksObtained: number | null;

  // =====================================
  // RESULT STATUS
  // =====================================

  @Column({
    type: 'enum',
    enum: AcademicResultStatus,
  })
  status: AcademicResultStatus;

  // =====================================
  // FEEDBACK
  // =====================================

  @Column({
    type: 'text',
    nullable: true,
  })
  feedback: string | null;

  // =====================================
  // GRADED BY
  // =====================================

  @Column({
    type: 'uuid',
    nullable: true,
  })
  gradedById: string | null;

  @Column({
    type: 'timestamp',
    nullable: true,
  })
  gradedAt: Date | null;

  // =====================================
  // TIMESTAMPS
  // =====================================

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
