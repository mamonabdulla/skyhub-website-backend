
import {
  Column, CreateDateColumn, Entity, Index,
  JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { CourseEnrollment } from './course-enrollment.entity';

@Entity('course_enrollment_events')
export class CourseEnrollmentEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_enrollment_events_enrollment')
  @ManyToOne(() => CourseEnrollment, (enrollment) => enrollment.events, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'enrollment_id' })
  enrollment: CourseEnrollment;

  @Column({ type: 'varchar', length: 50 })
  action: string;

  @Column({ type: 'jsonb', nullable: true })
  details: Record<string, unknown> | null;

  @Column({ type: 'uuid', nullable: true })
  performedById: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
