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

export enum EmploymentStatus {
  WORKING = 'WORKING',
  RESIGNED = 'RESIGNED',
  TERMINATED = 'TERMINATED',
  CONTRACT_ENDED = 'CONTRACT_ENDED',
}

export enum EmploymentType {
  FULL_TIME = 'FULL_TIME',
  PART_TIME = 'PART_TIME',
  INTERNSHIP = 'INTERNSHIP',
  CONTRACT = 'CONTRACT',
  FREELANCE = 'FREELANCE',
  OTHER = 'OTHER',
}

export enum EmploymentSource {
  ACADEMY_PLACEMENT = 'ACADEMY_PLACEMENT',
  ACADEMY_REFERRAL = 'ACADEMY_REFERRAL',
  SELF_MANAGED = 'SELF_MANAGED',
  OTHER = 'OTHER',
}

@Entity('student_employments')
@Check(
  'CHK_student_employment_dates',
  `"leavingDate" IS NULL OR "leavingDate" >= "joiningDate"`,
)
@Check(
  'CHK_student_employment_status_dates',
  `(
    ("status" = 'WORKING' AND "leavingDate" IS NULL)
    OR
    ("status" <> 'WORKING' AND "leavingDate" IS NOT NULL)
  )`,
)
export class StudentEmployment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_student_employment_student')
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
  companyName: string;

  @Column({
    type: 'varchar',
    length: 150,
  })
  designation: string;

  @Column({
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  department: string | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  officeLocation: string | null;

  @Column({
    type: 'enum',
    enum: EmploymentType,
    default: EmploymentType.FULL_TIME,
  })
  employmentType: EmploymentType;

  @Column({
    type: 'enum',
    enum: EmploymentSource,
    default: EmploymentSource.SELF_MANAGED,
  })
  source: EmploymentSource;

  @Index('IDX_student_employment_joining_date')
  @Column({
    type: 'date',
  })
  joiningDate: string;

  @Column({
    type: 'date',
    nullable: true,
  })
  leavingDate: string | null;

  @Index('IDX_student_employment_status')
  @Column({
    type: 'enum',
    enum: EmploymentStatus,
    default: EmploymentStatus.WORKING,
  })
  status: EmploymentStatus;

  @Column({
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
  })
  monthlySalary: string | null;

  @Column({
    type: 'varchar',
    length: 3,
    default: 'BDT',
  })
  salaryCurrency: string;

  @Column({
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  contactPerson: string | null;

  @Column({
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  contactPhone: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  leavingReason: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  notes: string | null;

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