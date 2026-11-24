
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

import { Student } from './student.entity';
import { User } from '../../user/entities/user.entity';

export enum StudentDocumentStatus {
  PENDING = 'PENDING',
  VERIFIED = 'VERIFIED',
  REJECTED = 'REJECTED',
}

@Entity('student_documents')
export class StudentDocument {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @ManyToOne(() => Student, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'student_id' })
  student: Student;

  @Column({
    type: 'varchar',
    length: 100,
  })
  documentType: string;

  @Column({
    type: 'varchar',
    length: 255,
  })
  fileName: string;

  @Column({
    type: 'text',
  })
  storageKey: string;

  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  mimeType: string | null;

  @Column({
    type: 'enum',
    enum: StudentDocumentStatus,
    default: StudentDocumentStatus.PENDING,
  })
  status: StudentDocumentStatus;

  @Column({
    type: 'text',
    nullable: true,
  })
  verificationNotes: string | null;

  @ManyToOne(() => User, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'verified_by_id' })
  verifiedBy: User | null;

  @Column({
    type: 'timestamp',
    nullable: true,
  })
  verifiedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
