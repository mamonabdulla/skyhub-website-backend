import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  Unique,
} from 'typeorm';

import { CourseEnrollment } from '../../course/entities/course-enrollment.entity';

import { CourseFinalResult } from '../../academic/entities/course-final-result.entity';

export enum CertificateStatus {
  ISSUED = 'ISSUED',
  REVOKED = 'REVOKED',
}

@Entity('student_certificates')
@Unique('UQ_student_certificate_enrollment', ['enrollment'])
export class StudentCertificate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_student_certificate_number', {
    unique: true,
  })
  @Column({
    type: 'varchar',
    length: 100,
  })
  certificateNumber: string;

  @ManyToOne(() => CourseEnrollment, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'enrollment_id',
  })
  enrollment: CourseEnrollment;

  @ManyToOne(() => CourseFinalResult, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'final_result_id',
  })
  finalResult: CourseFinalResult;

  @Column({
    type: 'varchar',
    length: 150,
  })
  studentName: string;

  @Column({
    type: 'varchar',
    length: 200,
  })
  courseName: string;

  @Column({
    type: 'varchar',
    length: 100,
  })
  batchCode: string;

  @Column({
    type: 'date',
  })
  courseCompletedOn: string;

  @Column({
    type: 'date',
  })
  issuedOn: string;

  @Index('IDX_student_certificate_status')
  @Column({
    type: 'enum',
    enum: CertificateStatus,
    default: CertificateStatus.ISSUED,
  })
  status: CertificateStatus;

  @Column({
    type: 'text',
    nullable: true,
  })
  notes: string | null;

  @Column({
    type: 'uuid',
    nullable: true,
  })
  issuedById: string | null;

  @Column({
    type: 'timestamptz',
    nullable: true,
  })
  revokedAt: Date | null;

  @Column({
    type: 'uuid',
    nullable: true,
  })
  revokedById: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  revocationReason: string | null;

  @CreateDateColumn({
    type: 'timestamptz',
  })
  createdAt: Date;

  @UpdateDateColumn({
    type: 'timestamptz',
  })
  updatedAt: Date;
}