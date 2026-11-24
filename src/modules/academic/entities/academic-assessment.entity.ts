
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { CourseBatch } from '../../course/entities/course-batch.entity';

import { AcademicAssessmentResult } from './academic-assessment-result.entity';

// =====================================
// ASSESSMENT TYPE
// =====================================

export enum AcademicAssessmentType {
  QUIZ = 'QUIZ',
  ASSIGNMENT = 'ASSIGNMENT',
  CLASS_TEST = 'CLASS_TEST',
  PRACTICAL = 'PRACTICAL',
  MIDTERM = 'MIDTERM',
  FINAL = 'FINAL',
  OTHER = 'OTHER',
}

// =====================================
// ASSESSMENT STATUS
// =====================================

export enum AcademicAssessmentStatus {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
  CLOSED = 'CLOSED',
}

// =====================================
// ACADEMIC ASSESSMENT ENTITY
// =====================================

@Entity('academic_assessments')
export class AcademicAssessment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // =====================================
  // BATCH RELATION
  // =====================================

  @Index('IDX_academic_assessment_batch')
  @ManyToOne(
    () => CourseBatch,
    {
      nullable: false,
      onDelete: 'RESTRICT',
    },
  )
  @JoinColumn({
    name: 'batch_id',
  })
  batch: CourseBatch;

  // =====================================
  // ASSESSMENT INFORMATION
  // =====================================

  @Column({
    type: 'varchar',
    length: 200,
  })
  title: string;

  @Column({
    type: 'enum',
    enum: AcademicAssessmentType,
  })
  type: AcademicAssessmentType;

  @Column({
    type: 'text',
    nullable: true,
  })
  description: string | null;

  @Column({
    type: 'date',
    nullable: true,
  })
  assessmentDate: string | null;

  // =====================================
  // MARKS CONFIGURATION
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

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  passMarks: number;

  // =====================================
  // STATUS
  // =====================================

  @Column({
    type: 'enum',
    enum: AcademicAssessmentStatus,
    default: AcademicAssessmentStatus.DRAFT,
  })
  status: AcademicAssessmentStatus;

  // =====================================
  // CREATED BY
  // =====================================

  @Column({
    type: 'uuid',
    nullable: true,
  })
  createdById: string | null;

  // =====================================
  // ASSESSMENT RESULTS
  // =====================================

  @OneToMany(
    () => AcademicAssessmentResult,
    (result) => result.assessment,
  )
  results: AcademicAssessmentResult[];

  // =====================================
  // TIMESTAMPS
  // =====================================

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
