
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { Role } from '../../permission/entities/role.entity';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({
    type: 'varchar',
    unique: true,
  })
  email: string;

  @Column({
    type: 'varchar',
  })
  password: string;

  @Column({
    type: 'varchar',
    nullable: true,
  })
  phone: string | null;

  @Column({
    type: 'varchar',
    nullable: true,
  })
  gender: string | null;

  @Column({
    type: 'varchar',
    nullable: true,
  })
  avatar: string | null;

  @Column({
    default: true,
  })
  isActive: boolean;

  @Column({
    default: false,
  })
  emailVerified: boolean;

  @Column({
    type: 'varchar',
    nullable: true,
  })
  emailVerificationToken: string | null;

  @Column({
    type: 'timestamp',
    nullable: true,
  })
  emailVerificationExpires: Date | null;

  @Column({
    type: 'varchar',
    nullable: true,
  })
  passwordResetToken: string | null;

  @Column({
    type: 'timestamp',
    nullable: true,
  })
  passwordResetExpires: Date | null;

  @Column({
    type: 'timestamp',
    nullable: true,
  })
  lastLoginAt: Date | null;

  // ACCOUNT LOCKOUT: FAILED LOGIN ATTEMPTS
  @Column({
    type: 'int',
    default: 0,
  })
  failedLoginAttempts: number;

  // ACCOUNT LOCKOUT: EXPIRATION TIME
  @Column({
    type: 'timestamp',
    nullable: true,
  })
  lockedUntil: Date | null;

  // ADMIN PORTAL: USER ROLE
  @ManyToOne(() => Role, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({
    name: 'role_id',
  })
  role: Role | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
