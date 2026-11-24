import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

@Entity('auth_audit_logs')
export class AuthAuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Nullable so attempted logins for unknown accounts can still be recorded.
  // No foreign key: deleting a user should not automatically remove security history.
  @Index()
  @Column({ type: 'uuid', nullable: true })
  userId: string | null;

  @Index()
  @Column({ type: 'varchar', length: 80 })
  eventType: string;

  @Column({ type: 'varchar', length: 45, nullable: true })
  ipAddress: string | null;

  @Column({ type: 'text', nullable: true })
  userAgent: string | null;

  // Only non-sensitive details. Never store passwords or raw tokens here.
  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, string | number | boolean | null> | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;
}
