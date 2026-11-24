import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

import { User } from '../../user/entities/user.entity';

@Entity('user_sessions')
export class UserSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User, {
    onDelete: 'CASCADE',
  })
  user: User;

  @Column()
  refreshTokenHash: string;

  // Retain the immediately preceding refresh-token hash so reuse of
  // the last rotated token can be detected by AuthService.
  // This is not a complete history of all previously rotated tokens.
  @Column({
    type: 'varchar',
    nullable: true,
  })
  previousRefreshTokenHash: string | null;

  @Column({
    nullable: true,
  })
  ipAddress: string;

  @Column({
    nullable: true,
  })
  userAgent: string;

  @Column({
    default: true,
  })
  isActive: boolean;

  @Column({
    type: 'timestamp',
  })
  expiresAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
