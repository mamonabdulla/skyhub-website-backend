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

import { StudentBusiness } from './student-business.entity';

export enum BusinessSupportType {
  BUSINESS_GUIDANCE = 'BUSINESS_GUIDANCE',
  TRADE_LICENSE = 'TRADE_LICENSE',
  CIVIL_AVIATION = 'CIVIL_AVIATION',
  IATA_SUPPORT = 'IATA_SUPPORT',
  GDS_SUB_ID = 'GDS_SUB_ID',
  AIR_TICKET_SUPPLY = 'AIR_TICKET_SUPPLY',
  VISA_PROCESSING = 'VISA_PROCESSING',
  HOTEL_RESERVATION = 'HOTEL_RESERVATION',
  HAJJ_UMRAH_SUPPORT = 'HAJJ_UMRAH_SUPPORT',
  SKYBOOKS = 'SKYBOOKS',
  SKYTRADE = 'SKYTRADE',
  SKYMULATOR = 'SKYMULATOR',
  TECHNICAL_SUPPORT = 'TECHNICAL_SUPPORT',
  MARKETING_SUPPORT = 'MARKETING_SUPPORT',
  OTHER = 'OTHER',
}

export enum BusinessSupportStatus {
  REQUESTED = 'REQUESTED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

@Entity('student_business_supports')
@Check(
  'CHK_student_business_support_dates',
  `"completedOn" IS NULL OR "completedOn" >= "requestedOn"`,
)
@Check(
  'CHK_student_business_support_status_dates',
  `(
    ("status" = 'COMPLETED' AND "completedOn" IS NOT NULL)
    OR
    ("status" <> 'COMPLETED' AND "completedOn" IS NULL)
  )`,
)
export class StudentBusinessSupport {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_student_business_support_business')
  @ManyToOne(() => StudentBusiness, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'business_id',
  })
  business: StudentBusiness;

  @Column({
    type: 'enum',
    enum: BusinessSupportType,
  })
  supportType: BusinessSupportType;

  @Column({
    type: 'varchar',
    length: 200,
  })
  title: string;

  @Column({
    type: 'text',
    nullable: true,
  })
  description: string | null;

  @Index('IDX_student_business_support_status')
  @Column({
    type: 'enum',
    enum: BusinessSupportStatus,
    default: BusinessSupportStatus.REQUESTED,
  })
  status: BusinessSupportStatus;

  @Column({
    type: 'date',
  })
  requestedOn: string;

  @Column({
    type: 'date',
    nullable: true,
  })
  completedOn: string | null;

  @Column({
    type: 'uuid',
    nullable: true,
  })
  assignedToId: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  outcome: string | null;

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