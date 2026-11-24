import {
  Controller,
  Get,
} from '@nestjs/common';

import { DashboardService } from
  './dashboard.service';

import { Roles } from
  '../../common/decorators/roles.decorator';

import { SystemRole } from
  '../permission/entities/role.entity';

// =====================================
// DASHBOARD CONTROLLER
// =====================================

@Roles(
  SystemRole.SUPER_ADMIN,
  SystemRole.ADMIN,
)
@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly dashboardService:
      DashboardService,
  ) {}

  // =====================================
  // DASHBOARD OVERVIEW
  // GET /dashboard/overview
  // =====================================

  @Get('overview')
  getOverview() {
    return this.dashboardService.getOverview();
  }
}