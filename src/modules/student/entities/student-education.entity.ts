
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

@Entity('student_educations')
export class StudentEducation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @ManyToOne(() => Student, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'student_id' })
  student: Student;

  @Column({ type: 'varchar', length: 100 })
  qualification: string;

  @Column({
    type: 'varchar',
    length: 180,
    nullable: true,
  })
  institution: string | null;

  @Column({
    type: 'varchar',
    length: 120,
    nullable: true,
  })
  boardOrUniversity: string | null;

  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  subjectOrGroup: string | null;

  @Column({
    type: 'varchar',
    length: 10,
    nullable: true,
  })
  passingYear: string | null;

  @Column({
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  result: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
