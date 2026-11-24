
import {
  Column, CreateDateColumn, Entity, Index,
  JoinColumn, ManyToOne, OneToMany,
  PrimaryGeneratedColumn, UpdateDateColumn, Unique,
} from 'typeorm';
import { AcademyCourse } from './course.entity';
import { CourseEnrollment } from './course-enrollment.entity';

export enum BatchStatus {
  PLANNED = 'PLANNED',
  RUNNING = 'RUNNING',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

@Entity('academy_batches')
@Unique('UQ_academy_batch_course_code', ['course', 'batchCode'])
export class CourseBatch {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => AcademyCourse, (course) => course.batches, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'course_id' })
  course: AcademyCourse;

  @Column({ type: 'varchar', length: 60 })
  batchCode: string;

  @Column({ type: 'varchar', length: 180, nullable: true })
  title: string | null;

  @Column({ type: 'date', nullable: true })
  startDate: string | null;

  @Column({ type: 'date', nullable: true })
  endDate: string | null;

  @Column({ type: 'varchar', length: 180, nullable: true })
  schedule: string | null;

  @Column({ type: 'integer', nullable: true })
  capacity: number | null;

  @Column({ type: 'uuid', nullable: true })
  instructorId: string | null;

  @Column({
    type: 'enum',
    enum: BatchStatus,
    default: BatchStatus.PLANNED,
  })
  status: BatchStatus;

  @OneToMany(() => CourseEnrollment, (enrollment) => enrollment.batch)
  enrollments: CourseEnrollment[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
