import {
  Column, CreateDateColumn, Entity, Index,
  JoinColumn, ManyToOne, OneToMany,
  PrimaryGeneratedColumn, UpdateDateColumn,
} from 'typeorm';

import { Student } from '../../student/entities/student.entity';
import { AcademyCourse } from './course.entity';
import { CourseBatch } from './course-batch.entity';
import { CourseEnrollmentEvent } from './course-enrollment-event.entity';

export enum EnrollmentStatus {
  PENDING = 'PENDING',
  ACTIVE = 'ACTIVE',
  ON_HOLD = 'ON_HOLD',
  COMPLETED = 'COMPLETED',
  WITHDRAWN = 'WITHDRAWN',
  TRANSFERRED = 'TRANSFERRED',
  CANCELLED = 'CANCELLED',
}

@Entity('course_enrollments')
@Index('IDX_enrollment_student_course', ['student', 'course'])
export class CourseEnrollment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Student, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'student_id' })
  student: Student;

  @ManyToOne(() => AcademyCourse, (course) => course.enrollments, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'course_id' })
  course: AcademyCourse;

  @ManyToOne(() => CourseBatch, (batch) => batch.enrollments, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'batch_id' })
  batch: CourseBatch;

  @Column({
    type: 'enum',
    enum: EnrollmentStatus,
    default: EnrollmentStatus.PENDING,
  })
  status: EnrollmentStatus;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  feeAtEnrollment: string;

  @Column({ type: 'date', default: () => 'CURRENT_DATE' })
  enrolledOn: string;

  // =====================================
  // ACTUAL COURSE COMPLETION DATE
  // =====================================

  @Column({
    type: 'date',
    nullable: true,
  })
  completedOn: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'uuid', nullable: true })
  createdById: string | null;

  @OneToMany(() => CourseEnrollmentEvent, (event) => event.enrollment)
  events: CourseEnrollmentEvent[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}