import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { User } from '../../user/entities/user.entity';

export enum StudentImportStatus {
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  PARTIAL = 'PARTIAL',
  FAILED = 'FAILED',
}

@Entity('student_import_histories')
export class StudentImportHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({
    type: 'varchar',
    length: 60,
  })
  importId: string;

  @Column({
    type: 'varchar',
    length: 255,
  })
  fileName: string;

  @Column({
    type: 'varchar',
    length: 64,
  })
  fileHash: string;

  @Column({
    type: 'integer',
    default: 0,
  })
  totalRows: number;

  @Column({
    type: 'integer',
    default: 0,
  })
  successfulRows: number;

  @Column({
    type: 'integer',
    default: 0,
  })
  duplicateRows: number;

  @Column({
    type: 'integer',
    default: 0,
  })
  failedRows: number;

  @Column({
    type: 'integer',
    default: 0,
  })
  createdStudents: number;

  @Column({
    type: 'integer',
    default: 0,
  })
  createdAdmissions: number;

  @Column({
    type: 'integer',
    default: 0,
  })
  createdEducationRecords: number;

  @Column({
    type: 'integer',
    default: 0,
  })
  createdEnrollments: number;

  @Index()
  @Column({
    type: 'enum',
    enum: StudentImportStatus,
    default: StudentImportStatus.PROCESSING,
  })
  status: StudentImportStatus;

  @Column({
    type: 'jsonb',
    nullable: true,
  })
  errorSummary: Record<string, unknown> | null;

  @ManyToOne(() => User, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({
    name: 'imported_by_id',
  })
  importedBy: User | null;

  @Column({
    type: 'timestamptz',
    nullable: true,
  })
  completedAt: Date | null;

  @CreateDateColumn({
    type: 'timestamptz',
  })
  createdAt: Date;

  @UpdateDateColumn({
    type: 'timestamptz',
  })
  updatedAt: Date;
}