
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

import { AttendanceSession } from './attendance-session.entity';

// =====================================
// ATTENDANCE STATUS
// =====================================

export enum AttendanceStatus {
  PRESENT = 'PRESENT',
  ABSENT = 'ABSENT',
  LATE = 'LATE',
  EXCUSED = 'EXCUSED',
}

// =====================================
// ATTENDANCE RECORD ENTITY
// =====================================

@Entity('attendance_records')
@Unique(
  'UQ_attendance_session_enrollment',
  ['session', 'enrollment'],
)
export class AttendanceRecord {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // =====================================
  // CLASS SESSION
  // =====================================

  @Index('IDX_attendance_record_session')
  @ManyToOne(
    () => AttendanceSession,
    (session) => session.records,
    {
      nullable: false,
      onDelete: 'CASCADE',
    },
  )
  @JoinColumn({
    name: 'session_id',
  })
  session: AttendanceSession;

  // =====================================
  // STUDENT COURSE ENROLLMENT
  // =====================================

  @Index('IDX_attendance_record_enrollment')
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
  // ATTENDANCE INFORMATION
  // =====================================

  @Column({
    type: 'enum',
    enum: AttendanceStatus,
  })
  status: AttendanceStatus;

  @Column({
    type: 'text',
    nullable: true,
  })
  remarks: string | null;

  // =====================================
  // WHO MARKED ATTENDANCE
  // =====================================

  @Column({
    type: 'uuid',
    nullable: true,
  })
  markedById: string | null;

  // =====================================
  // TIMESTAMPS
  // =====================================

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
