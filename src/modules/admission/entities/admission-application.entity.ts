
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

import { Student } from '../../student/entities/student.entity';
import { User } from '../../user/entities/user.entity';

export enum AdmissionChannel {
  ONLINE = 'ONLINE',
  OFFLINE = 'OFFLINE',
  STAFF_ASSISTED = 'STAFF_ASSISTED',
}

export enum AdmissionStatus {
  ENQUIRY = 'ENQUIRY',
  COUNSELING = 'COUNSELING',
  APPLICATION_SUBMITTED = 'APPLICATION_SUBMITTED',
  MISSING_INFORMATION = 'MISSING_INFORMATION',
  ON_HOLD = 'ON_HOLD',
  APPROVED = 'APPROVED',
  ENROLLED = 'ENROLLED',
  REJECTED = 'REJECTED',
}

@Entity('admission_applications')
export class AdmissionApplication {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'varchar',
    unique: true,
  })
  applicationId: string;

  @Column({
    type: 'varchar',
    length: 150,
  })
  fullName: string;

  @Index()
  @Column({
    type: 'varchar',
    length: 30,
  })
  phone: string;

  @Index()
  @Column({
    type: 'varchar',
    length: 180,
    nullable: true,
  })
  email: string | null;

  @Column({
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  alternatePhone: string | null;

  @Column({
    type: 'date',
    nullable: true,
  })
  dateOfBirth: string | null;

  @Column({
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  gender: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  address: string | null;

  @Column({
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  educationLevel: string | null;

  @Column({
    type: 'varchar',
    length: 180,
    nullable: true,
  })
  institution: string | null;

  @Column({
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  preferredCourse: string | null;

  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  referralSource: string | null;

  @Column({
    type: 'enum',
    enum: AdmissionChannel,
    default: AdmissionChannel.ONLINE,
  })
  channel: AdmissionChannel;

  @Index()
  @Column({
    type: 'enum',
    enum: AdmissionStatus,
    default: AdmissionStatus.ENQUIRY,
  })
  status: AdmissionStatus;

  @Column({
    type: 'text',
    nullable: true,
  })
  reviewNotes: string | null;

  @Column({
    type: 'timestamp',
    nullable: true,
  })
  submittedAt: Date | null;

  @Column({
    type: 'timestamp',
    nullable: true,
  })
  approvedAt: Date | null;

  @ManyToOne(
    () => Student,
    (student) => student.applications,
    {
      nullable: true,
      onDelete: 'SET NULL',
    },
  )
  @JoinColumn({ name: 'student_id' })
  student: Student | null;

  @ManyToOne(
    () => User,
    {
      nullable: true,
      onDelete: 'SET NULL',
    },
  )
  @JoinColumn({ name: 'assigned_staff_id' })
  assignedStaff: User | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
