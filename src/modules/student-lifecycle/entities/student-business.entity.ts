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

export enum BusinessStatus {
  PLANNING = 'PLANNING',
  ACTIVE = 'ACTIVE',
  ON_HOLD = 'ON_HOLD',
  CLOSED = 'CLOSED',
}

export enum BusinessType {
  TRAVEL_AGENCY = 'TRAVEL_AGENCY',
  AIR_TICKETING = 'AIR_TICKETING',
  VISA_CONSULTANCY = 'VISA_CONSULTANCY',
  TOUR_OPERATOR = 'TOUR_OPERATOR',
  HAJJ_UMRAH = 'HAJJ_UMRAH',
  ONLINE_TRAVEL_BUSINESS = 'ONLINE_TRAVEL_BUSINESS',
  OTHER = 'OTHER',
}

export enum BusinessSource {
  ACADEMY_SUPPORTED = 'ACADEMY_SUPPORTED',
  SELF_MANAGED = 'SELF_MANAGED',
  PARTNERSHIP = 'PARTNERSHIP',
  OTHER = 'OTHER',
}

@Entity('student_businesses')
@Check(
  'CHK_student_business_dates',
  `(
    "closedOn" IS NULL
    OR (
      "startedOn" IS NOT NULL
      AND "closedOn" >= "startedOn"
    )
  )`,
)
@Check(
  'CHK_student_business_status_dates',
  `(
    ("status" = 'PLANNING' AND "closedOn" IS NULL)
    OR
    ("status" IN ('ACTIVE', 'ON_HOLD')
      AND "startedOn" IS NOT NULL
      AND "closedOn" IS NULL)
    OR
    ("status" = 'CLOSED'
      AND "startedOn" IS NOT NULL
      AND "closedOn" IS NOT NULL)
  )`,
)
export class StudentBusiness {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_student_business_student')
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
  businessName: string;

  @Column({
    type: 'enum',
    enum: BusinessType,
  })
  businessType: BusinessType;

  @Column({
    type: 'enum',
    enum: BusinessSource,
    default: BusinessSource.SELF_MANAGED,
  })
  source: BusinessSource;

  @Index('IDX_student_business_status')
  @Column({
    type: 'enum',
    enum: BusinessStatus,
    default: BusinessStatus.PLANNING,
  })
  status: BusinessStatus;

  @Column({
    type: 'date',
    nullable: true,
  })
  startedOn: string | null;

  @Column({
    type: 'date',
    nullable: true,
  })
  closedOn: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  officeAddress: string | null;

  @Column({
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  businessPhone: string | null;

  @Column({
    type: 'varchar',
    length: 180,
    nullable: true,
  })
  businessEmail: string | null;

  @Column({
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  website: string | null;

  @Column({
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  facebookPage: string | null;

  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  tradeLicenseNumber: string | null;

  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  civilAviationRegistration: string | null;

  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  iataNumber: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  closureReason: string | null;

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