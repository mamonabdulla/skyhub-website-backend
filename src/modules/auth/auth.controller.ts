import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Post,
  Req,
  Res,
  Query,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';

import { ApiBearerAuth } from '@nestjs/swagger';
import {
  Throttle,
  ThrottlerGuard,
} from '@nestjs/throttler';

import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { timingSafeEqual } from 'crypto';

import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { LogoutDto } from './dto/logout.dto';
import { RegisterDto } from './dto/register.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { SystemRole } from '../permission/entities/role.entity';

// AUTHENTICATED USER INFORMATION
type AuthenticatedRequest = Request & {
  user: {
    id: string;
    email: string;
    name: string;
    role: string | null;
  };
};

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  // ========================================
  // REFRESH TOKEN COOKIE CONFIGURATION
  // ========================================

  private getRefreshCookieOptions() {
    const isProduction =
      this.configService.get<string>('NODE_ENV') ===
      'production';

    return {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax' as const,
      path: '/auth',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    };
  }

  // CLEAR REFRESH TOKEN COOKIE
  private clearRefreshCookie(res: Response) {
    const { maxAge, ...clearOptions } =
      this.getRefreshCookieOptions();

    res.clearCookie(
      'skyhub_refresh_token',
      clearOptions,
    );
  }

  // ========================================
  // CHECK REQUEST ORIGIN
  // ========================================

  private assertTrustedOrigin(req: Request) {
    const origin = req.headers.origin;

    // Postman and other non-browser clients may omit Origin.
    if (!origin) {
      return;
    }

    const allowedOrigins = (
      this.configService.get<string>('CORS_ORIGINS') ?? ''
    )
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);

    if (!allowedOrigins.includes(origin)) {
      throw new ForbiddenException(
        'Request origin is not allowed',
      );
    }
  }

  // ========================================
  // READ REFRESH TOKEN
  // ========================================

  private getRefreshToken(
    req: Request,
    body?: Partial<RefreshTokenDto | LogoutDto>,
  ): string {
    const cookieToken: unknown =
      req.cookies?.skyhub_refresh_token;

    const bodyToken = body?.refreshToken;

    const token =
      typeof cookieToken === 'string' &&
      cookieToken.length > 0
        ? cookieToken
        : bodyToken;

    if (
      typeof token !== 'string' ||
      token.length === 0
    ) {
      throw new BadRequestException(
        'Refresh token is required',
      );
    }

    return token;
  }

  // ========================================
  // VERIFY INTERNAL SERVER-TO-SERVER REQUEST
  // ========================================

  private assertInternalRequest(req: Request) {
    const configuredSecret =
      this.configService.get<string>(
        'INTERNAL_AUTH_SECRET',
      );

    const providedSecret =
      req.headers['x-skyhub-internal-key'];

    if (
      !configuredSecret ||
      configuredSecret.length < 32 ||
      typeof providedSecret !== 'string'
    ) {
      throw new ForbiddenException(
        'Internal request is not authorized',
      );
    }

    const expected = Buffer.from(configuredSecret);
    const provided = Buffer.from(providedSecret);

    if (
      expected.length !== provided.length ||
      !timingSafeEqual(expected, provided)
    ) {
      throw new ForbiddenException(
        'Internal request is not authorized',
      );
    }
  }

  // ========================================
  // REGISTER - SUPER_ADMIN ONLY
  // ========================================

  @ApiBearerAuth()
  @Roles(SystemRole.SUPER_ADMIN)
  @Post('register')
  register(
    @Body() registerDto: RegisterDto,
  ) {
    return this.authService.register(registerDto);
  }

  // ========================================
  // VERIFY EMAIL
  // ========================================

  @Public()
  @Get('verify-email')
  verifyEmail(
    @Query('token') token: string,
  ) {
    return this.authService.verifyEmail(token);
  }

  // ========================================
  // RESEND VERIFICATION
  // ========================================

  @Public()
  @Post('resend-verification')
  resendVerification(
    @Body('email') email: string,
  ) {
    return this.authService.resendVerificationEmail(email);
  }

  // ========================================
  // FORGOT PASSWORD WITH RATE LIMITING
  // Maximum 3 requests within 15 minutes
  // ========================================

  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({
    default: {
      limit: 3,
      ttl: 15 * 60 * 1000,
    },
  })
  @Post('forgot-password')
  forgotPassword(
    @Body() forgotPasswordDto: ForgotPasswordDto,
  ) {
    return this.authService.forgotPassword(
      forgotPasswordDto,
    );
  }

  // ========================================
  // RESET PASSWORD WITH RATE LIMITING
  // Maximum 5 requests within 15 minutes
  // ========================================

  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({
    default: {
      limit: 5,
      ttl: 15 * 60 * 1000,
    },
  })
  @Post('reset-password')
  resetPassword(
    @Body() resetPasswordDto: ResetPasswordDto,
  ) {
    return this.authService.resetPassword(
      resetPasswordDto,
    );
  }

  // ========================================
  // CHANGE PASSWORD (PROTECTED)
  // ========================================

  @ApiBearerAuth()
  @Post('change-password')
  changePassword(
    @Req() req: AuthenticatedRequest,
    @Body() changePasswordDto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(
      req.user.id,
      changePasswordDto,
    );
  }

  // ========================================
  // LOGIN WITH SESSION TRACKING
  // AND RATE LIMITING
  // ========================================

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('login')
  async login(
    @Body() loginDto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.assertTrustedOrigin(req);

    const userAgentHeader = req.headers['user-agent'];

    const sessionInfo = {
      ipAddress: req.ip,
      userAgent:
        typeof userAgentHeader === 'string'
          ? userAgentHeader
          : undefined,
    };

    const result = await this.authService.login(
      loginDto,
      sessionInfo,
    );

    // STORE REFRESH TOKEN ONLY IN HTTP-ONLY COOKIE
    res.cookie(
      'skyhub_refresh_token',
      result.refreshToken,
      this.getRefreshCookieOptions(),
    );

    // DO NOT EXPOSE REFRESH TOKEN IN JSON RESPONSE
    return {
      accessToken: result.accessToken,
    };
  }

  // ========================================
  // REFRESH ACCESS TOKEN
  // AND ROTATE REFRESH COOKIE
  // ========================================

  @Public()
  @Post('refresh')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body?: Partial<RefreshTokenDto>,
  ) {
    this.assertTrustedOrigin(req);

    const refreshToken = this.getRefreshToken(
      req,
      body,
    );

    const result = await this.authService.refresh({
      refreshToken,
    });

    // REPLACE COOKIE WITH NEW ROTATED REFRESH TOKEN
    res.cookie(
      'skyhub_refresh_token',
      result.refreshToken,
      this.getRefreshCookieOptions(),
    );

    // RETURN ACCESS TOKEN ONLY
    return {
      accessToken: result.accessToken,
    };
  }

  // ========================================
  // READ-ONLY ADMIN SESSION VALIDATION
  // INTERNAL SERVER-TO-SERVER ENDPOINT
  // ========================================

  @Public()
  @Post('admin-session/validate')
  async validateAdminSession(
    @Req() req: Request,
    @Body() body?: Partial<RefreshTokenDto>,
  ) {
    // Only trusted Next.js server requests may use this API.
    this.assertInternalRequest(req);

    // Prevent requests from untrusted browser origins.
    this.assertTrustedOrigin(req);

    const refreshToken = this.getRefreshToken(
      req,
      body,
    );

    // Does not rotate or modify the refresh token.
    const user =
      await this.authService.validateAdminRefreshSession(
        refreshToken,
      );

    return {
      authenticated: true,
      user,
      role: user.role,
    };
  }

  // ========================================
  // LOGOUT AND CLEAR REFRESH COOKIE
  // ========================================

  @Public()
  @Post('logout')
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body?: Partial<LogoutDto>,
  ) {
    this.assertTrustedOrigin(req);

    const refreshToken = this.getRefreshToken(
      req,
      body,
    );

    const result = await this.authService.logout({
      refreshToken,
    });

    // CLEAR COOKIE AFTER SUCCESSFUL BACKEND LOGOUT
    this.clearRefreshCookie(res);

    return result;
  }

  // ========================================
  // LOGOUT FROM ALL DEVICES (PROTECTED)
  // ========================================

  @ApiBearerAuth()
  @Post('logout-all')
  async logoutAll(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.assertTrustedOrigin(req);

    const result = await this.authService.logoutAll(
      req.user.id,
    );

    this.clearRefreshCookie(res);

    return result;
  }

  // ========================================
  // CURRENT USER SESSION
  // ========================================

  @ApiBearerAuth()
  @Get('session')
  session(
    @Req() req: AuthenticatedRequest,
  ) {
    return {
      user: req.user,
      role: req.user.role ?? null,
      permissions: [],
    };
  }

  // ========================================
  // GET ALL ACTIVE SESSIONS (PROTECTED)
  // ========================================

  @ApiBearerAuth()
  @Get('sessions')
  getActiveSessions(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.authService.getActiveSessions(
      req.user.id,
    );
  }

  // ========================================
  // REVOKE SPECIFIC SESSION (PROTECTED)
  // ========================================

  @ApiBearerAuth()
  @Delete('sessions/:id')
  revokeSession(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) sessionId: string,
  ) {
    return this.authService.revokeSession(
      req.user.id,
      sessionId,
    );
  }

  // ========================================
  // PROFILE
  // ========================================

  @ApiBearerAuth()
  @Get('profile')
  profile() {
    return {
      message: 'JWT is working',
    };
  }
}