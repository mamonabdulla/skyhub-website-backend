
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import { FinanceService } from './finance.service';

import {
  CreateStudentFeeAccountDto,
  RecordFeePaymentDto,
  RecordFeeRefundDto,
  StudentFeeAccountQueryDto,
  UpdateStudentFeeAccountDto,
  VoidFeeTransactionDto,
} from './dto/finance.dto';

import { Roles } from '../../common/decorators/roles.decorator';

import { SystemRole } from '../permission/entities/role.entity';

// =====================================
// AUTHENTICATED REQUEST TYPE
// =====================================

type AuthenticatedRequest = {
  user: {
    id: string;
    email: string;
    role: string;
  };
};

// =====================================
// FINANCE MANAGEMENT CONTROLLER
// =====================================

@Roles(
  SystemRole.SUPER_ADMIN,
  SystemRole.ADMIN,
)
@Controller('finance')
export class FinanceController {
  constructor(
    private readonly financeService: FinanceService,
  ) {}

  // =====================================
  // CREATE STUDENT FEE ACCOUNT
  // POST /finance/accounts
  // =====================================

  @Post('accounts')
  createAccount(
    @Body()
    dto: CreateStudentFeeAccountDto,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.financeService.createAccount(
      dto,
      request.user.id,
    );
  }

  // =====================================
  // LIST STUDENT FEE ACCOUNTS
  // GET /finance/accounts
  // =====================================

  @Get('accounts')
  listAccounts(
    @Query()
    query: StudentFeeAccountQueryDto,
  ) {
    return this.financeService.listAccounts(
      query,
    );
  }

  // =====================================
  // STUDENT FINANCE REPORT
  // GET /finance/students/:id/report
  // =====================================

  @Get('students/:id/report')
  getStudentReport(
    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.financeService.getStudentReport(
      id,
    );
  }

  // =====================================
  // BATCH FINANCE REPORT
  // GET /finance/batches/:id/report
  // =====================================

  @Get('batches/:id/report')
  getBatchReport(
    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.financeService.getBatchReport(
      id,
    );
  }

  // =====================================
  // VOID A FEE TRANSACTION
  // PATCH /finance/transactions/:id/void
  // =====================================

  @Patch('transactions/:id/void')
  voidTransaction(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body()
    dto: VoidFeeTransactionDto,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.financeService.voidTransaction(
      id,
      dto,
      request.user.id,
    );
  }

  // =====================================
  // GET SINGLE STUDENT FEE ACCOUNT
  // GET /finance/accounts/:id
  // =====================================

  @Get('accounts/:id')
  getAccount(
    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.financeService.getAccount(
      id,
    );
  }

  // =====================================
  // UPDATE STUDENT FEE ACCOUNT
  // PATCH /finance/accounts/:id
  // =====================================

  @Patch('accounts/:id')
  updateAccount(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body()
    dto: UpdateStudentFeeAccountDto,
  ) {
    return this.financeService.updateAccount(
      id,
      dto,
    );
  }

  // =====================================
  // RECORD STUDENT PAYMENT
  // POST /finance/accounts/:id/payments
  // =====================================

  @Post('accounts/:id/payments')
  recordPayment(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body()
    dto: RecordFeePaymentDto,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.financeService.recordPayment(
      id,
      dto,
      request.user.id,
    );
  }

  // =====================================
  // RECORD STUDENT REFUND
  // POST /finance/accounts/:id/refunds
  // =====================================

  @Post('accounts/:id/refunds')
  recordRefund(
    @Param('id', ParseUUIDPipe)
    id: string,

    @Body()
    dto: RecordFeeRefundDto,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.financeService.recordRefund(
      id,
      dto,
      request.user.id,
    );
  }
}
