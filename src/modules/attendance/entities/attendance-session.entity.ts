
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

import { AttendanceRecord } from './attendance-record.entity';

// =====================================
// ATTENDANCE SESSION STATUS
// =====================================

export enum AttendanceSessionStatus {
  SCHEDULED = 'SCHEDULED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

// =====================================
// ATTENDANCE SESSION ENTITY
// =====================================

@Entity('attendance_sessions')
export class AttendanceSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // =====================================
  // BATCH RELATION
  // =====================================

  @Index('IDX_attendance_session_batch')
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
  // CLASS INFORMATION
  // =====================================

  @Index('IDX_attendance_session_date')
  @Column({
    type: 'date',
  })
  sessionDate: string;

  @Column({
    type: 'varchar',
    length: 20,
    nullable: true,
  })
  startTime: string | null;

  @Column({
    type: 'varchar',
    length: 20,
    nullable: true,
  })
  endTime: string | null;

  @Column({
    type: 'varchar',
    length: 200,
  })
  topic: string;

  @Column({
    type: 'text',
    nullable: true,
  })
  description: string | null;

  // =====================================
  // CLASS STATUS
  // =====================================

  @Column({
    type: 'enum',
    enum: AttendanceSessionStatus,
    default: AttendanceSessionStatus.SCHEDULED,
  })
  status: AttendanceSessionStatus;

  // =====================================
  // STAFF REFERENCE
  // =====================================

  @Column({
    type: 'uuid',
    nullable: true,
  })
  createdById: string | null;

  // =====================================
  // ATTENDANCE RECORDS
  // =====================================

  @OneToMany(
    () => AttendanceRecord,
    (record) => record.session,
  )
  records: AttendanceRecord[];

  // =====================================
  // TIMESTAMPS
  // =====================================

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
