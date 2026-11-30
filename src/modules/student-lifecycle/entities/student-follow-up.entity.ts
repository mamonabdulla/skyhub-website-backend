import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  Check,
} from 'typeorm';

import { Student } from '../../student/entities/student.entity';

export enum FollowUpType {
  GENERAL = 'GENERAL',
  TRAINING = 'TRAINING',
  COURSE_COMPLETION = 'COURSE_COMPLETION',
  FINAL_EXAMINATION = 'FINAL_EXAMINATION',
  CERTIFICATE = 'CERTIFICATE',
  JOB_PLACEMENT = 'JOB_PLACEMENT',
  EMPLOYMENT = 'EMPLOYMENT',
  BUSINESS = 'BUSINESS',
  BUSINESS_SUPPORT = 'BUSINESS_SUPPORT',
  ALUMNI = 'ALUMNI',
  OTHER = 'OTHER',
}

export enum FollowUpChannel {
  PHONE_CALL = 'PHONE_CALL',
  WHATSAPP = 'WHATSAPP',
  EMAIL = 'EMAIL',
  IN_PERSON = 'IN_PERSON',
  MESSENGER = 'MESSENGER',
  SMS = 'SMS',
  OTHER = 'OTHER',
}

export enum FollowUpStatus {
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum FollowUpPriority {
  LOW = 'LOW',
  NORMAL = 'NORMAL',
  HIGH = 'HIGH',
  URGENT = 'URGENT',
}

export enum FollowUpOutcome {
  CONTACTED = 'CONTACTED',
  NO_RESPONSE = 'NO_RESPONSE',
  CALLBACK_REQUESTED = 'CALLBACK_REQUESTED',
  RESOLVED = 'RESOLVED',
  SUPPORT_REQUIRED = 'SUPPORT_REQUIRED',
  OTHER = 'OTHER',
}

@Entity('student_follow_ups')
@Check(
  'CHK_student_follow_up_completion',
  `(
    (
      "status" = 'COMPLETED'
      AND "completedAt" IS NOT NULL
      AND "outcome" IS NOT NULL
    )
    OR
    (
      "status" <> 'COMPLETED'
      AND "completedAt" IS NULL
    )
  )`,
)
export class StudentFollowUp {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_student_follow_up_student')
  @ManyToOne(() => Student, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'student_id',
  })
  student: Student;

  @Column({
    type: 'varchar',
    length: 200,
  })
  title: string;

  @Column({
    type: 'enum',
    enum: FollowUpType,
    default: FollowUpType.GENERAL,
  })
  followUpType: FollowUpType;

  @Column({
    type: 'enum',
    enum: FollowUpChannel,
    nullable: true,
  })
  channel: FollowUpChannel | null;

  @Index('IDX_student_follow_up_priority')
  @Column({
    type: 'enum',
    enum: FollowUpPriority,
    default: FollowUpPriority.NORMAL,
  })
  priority: FollowUpPriority;

  @Index('IDX_student_follow_up_status')
  @Column({
    type: 'enum',
    enum: FollowUpStatus,
    default: FollowUpStatus.PENDING,
  })
  status: FollowUpStatus;

  @Index('IDX_student_follow_up_scheduled_date')
  @Column({
    type: 'date',
  })
  scheduledOn: string;

  @Column({
    type: 'timestamptz',
    nullable: true,
  })
  contactedAt: Date | null;

  @Column({
    type: 'enum',
    enum: FollowUpOutcome,
    nullable: true,
  })
  outcome: FollowUpOutcome | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  notes: string | null;

  @Column({
    type: 'date',
    nullable: true,
  })
  nextFollowUpOn: string | null;

  @Index('IDX_student_follow_up_assigned_to')
  @Column({
    type: 'uuid',
    nullable: true,
  })
  assignedToId: string | null;

  @Column({
    type: 'timestamptz',
    nullable: true,
  })
  completedAt: Date | null;

  @Column({
    type: 'uuid',
    nullable: true,
  })
  completedById: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  cancellationReason: string | null;

  @Column({
    type: 'uuid',
    nullable: true,
  })
  createdById: string | null;

  @Column({
    type: 'uuid',
    nullable: true,
  })
  updatedById: string | null;

  @CreateDateColumn({
    type: 'timestamptz',
  })
  createdAt: Date;

  @UpdateDateColumn({
    type: 'timestamptz',
  })
  updatedAt: Date;
}