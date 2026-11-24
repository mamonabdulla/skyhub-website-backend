
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToMany,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

import { AdmissionApplication } from '../../admission/entities/admission-application.entity';

@Entity('students')
export class Student {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', unique: true })
  studentId: string;

  @Column({ type: 'varchar', length: 150 })
  fullName: string;

  @Index()
  @Column({ type: 'varchar', length: 30 })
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
  presentAddress: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  permanentAddress: string | null;

  @Column({
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  guardianName: string | null;

  @Column({
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  guardianPhone: string | null;

  @Column({
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  emergencyContact: string | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  photo: string | null;

  @Column({
    type: 'boolean',
    default: true,
  })
  isActive: boolean;

  @OneToMany(
    () => AdmissionApplication,
    (application) => application.student,
  )
  applications: AdmissionApplication[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
