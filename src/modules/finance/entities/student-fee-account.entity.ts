
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

import { CourseEnrollment } from
  '../../course/entities/course-enrollment.entity';

import { StudentFeeTransaction } from
  './student-fee-transaction.entity';

// =====================================
// STUDENT FEE ACCOUNT
// =====================================

@Entity('student_fee_accounts')
@Unique(
  'UQ_student_fee_account_enrollment',
  ['enrollment'],
)
@Check(
  'CHK_student_fee_valid_amounts',
  `"courseFee" >= 0 AND
   "discountAmount" >= 0 AND
   "discountAmount" <= "courseFee"`,
)
export class StudentFeeAccount {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // =====================================
  // COURSE ENROLLMENT
  // =====================================

  @OneToOne(
    () => CourseEnrollment,
    {
      nullable: false,
      onDelete: 'RESTRICT',
    },
  )
  @JoinColumn({
    name: 'enrollment_id',
  })
  enrollment: CourseEnrollment;

  // =====================================
  // COURSE FEE
  // =====================================

  // Store monetary values as decimal strings
  // to avoid floating-point precision loss.

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
  })
  courseFee: string;

  // =====================================
  // DISCOUNT
  // =====================================

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    default: '0.00',
  })
  discountAmount: string;

  // =====================================
  // PAYMENT DUE DATE
  // =====================================

  @Column({
    type: 'date',
    nullable: true,
  })
  dueDate: string | null;

  // =====================================
  // ACCOUNT REMARKS
  // =====================================

  @Column({
    type: 'text',
    nullable: true,
  })
  remarks: string | null;

  // =====================================
  // CREATED BY
  // =====================================

  @Column({
    type: 'uuid',
    nullable: true,
  })
  createdById: string | null;

  // =====================================
  // TRANSACTIONS
  // =====================================

  @OneToMany(
    () => StudentFeeTransaction,
    (transaction) => transaction.account,
  )
  transactions: StudentFeeTransaction[];

  // =====================================
  // TIMESTAMPS
  // =====================================

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
