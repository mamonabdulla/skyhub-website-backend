
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { StudentFeeAccount } from
  './student-fee-account.entity';

// =====================================
// TRANSACTION TYPE
// =====================================

export enum FeeTransactionType {
  PAYMENT = 'PAYMENT',
  REFUND = 'REFUND',
}

// =====================================
// TRANSACTION STATUS
// =====================================

export enum FeeTransactionStatus {
  POSTED = 'POSTED',
  VOIDED = 'VOIDED',
}

// =====================================
// PAYMENT METHOD
// =====================================

export enum FeePaymentMethod {
  CASH = 'CASH',
  BKASH = 'BKASH',
  NAGAD = 'NAGAD',
  BANK_TRANSFER = 'BANK_TRANSFER',
  CARD = 'CARD',
  OTHER = 'OTHER',
}

// =====================================
// STUDENT FEE TRANSACTION
// =====================================

@Entity('student_fee_transactions')
@Check(
  'CHK_student_fee_transaction_positive',
  '"amount" > 0',
)
export class StudentFeeTransaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // =====================================
  // FEE ACCOUNT
  // =====================================

  @Index('IDX_student_fee_transaction_account')
  @ManyToOne(
    () => StudentFeeAccount,
    (account) => account.transactions,
    {
      nullable: false,
      onDelete: 'RESTRICT',
    },
  )
  @JoinColumn({
    name: 'account_id',
  })
  account: StudentFeeAccount;

  // =====================================
  // TRANSACTION TYPE
  // =====================================

  @Column({
    type: 'enum',
    enum: FeeTransactionType,
  })
  type: FeeTransactionType;

  // =====================================
  // AMOUNT
  // =====================================

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
  })
  amount: string;

  // =====================================
  // PAYMENT METHOD
  // =====================================

  @Column({
    type: 'enum',
    enum: FeePaymentMethod,
  })
  method: FeePaymentMethod;

  // =====================================
  // TRANSACTION DATE
  // =====================================

  @Index('IDX_student_fee_transaction_date')
  @Column({
    type: 'date',
  })
  transactionDate: string;

  // =====================================
  // EXTERNAL REFERENCE
  // =====================================

  @Column({
    type: 'varchar',
    length: 120,
    nullable: true,
  })
  referenceNumber: string | null;

  // =====================================
  // REMARKS
  // =====================================

  @Column({
    type: 'text',
    nullable: true,
  })
  remarks: string | null;

  // =====================================
  // TRANSACTION STATUS
  // =====================================

  @Column({
    type: 'enum',
    enum: FeeTransactionStatus,
    default: FeeTransactionStatus.POSTED,
  })
  status: FeeTransactionStatus;

  // =====================================
  // RECORDED BY
  // =====================================

  @Column({
    type: 'uuid',
    nullable: true,
  })
  recordedById: string | null;

  // =====================================
  // VOID INFORMATION
  // =====================================

  @Column({
    type: 'uuid',
    nullable: true,
  })
  voidedById: string | null;

  @Column({
    type: 'timestamp',
    nullable: true,
  })
  voidedAt: Date | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  voidReason: string | null;

  // =====================================
  // TIMESTAMPS
  // =====================================

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
