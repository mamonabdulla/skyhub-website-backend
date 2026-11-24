
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';

import { Student } from './student.entity';
import { User } from '../../user/entities/user.entity';
import { AdmissionApplication } from '../../admission/entities/admission-application.entity';

@Entity('student_activities')
export class StudentActivity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @ManyToOne(() => Student, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'student_id' })
  student: Student;

  @ManyToOne(() => AdmissionApplication, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'application_id' })
  application: AdmissionApplication | null;

  @Column({
    type: 'varchar',
    length: 100,
  })
  activityType: string;

  @Column({
    type: 'text',
  })
  description: string;

  @Column({
    type: 'jsonb',
    nullable: true,
  })
  metadata: Record<string, unknown> | null;

  @ManyToOne(() => User, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'performed_by_id' })
  performedBy: User | null;

  @CreateDateColumn({
    type: 'timestamptz',
  })
  createdAt: Date;
}
