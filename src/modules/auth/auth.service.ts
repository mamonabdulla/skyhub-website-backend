import {
  Injectable,
  Logger,
  BadRequestException,
  UnauthorizedException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan, EntityManager } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';
import { randomBytes, createHash } from 'crypto';

import { User } from '../user/entities/user.entity';
import { UserSession } from './entities/user-session.entity';
import { AuthAuditLog } from './entities/auth-audit-log.entity';

import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { LogoutDto } from './dto/logout.dto';
import { RegisterDto } from './dto/register.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

import { Role, SystemRole } from '../permission/entities/role.entity';


import { MailService } from '../mail/mail.service';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  private readonly PASSWORD_RESET_EXPIRY_MS =
    15 * 60 * 1000;

  private readonly PASSWORD_RESET_COOLDOWN_MS =
    2 * 60 * 1000;
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(UserSession)
    private readonly userSessionRepository: Repository<UserSession>,

    private readonly jwtService: JwtService,

    private readonly mailService: MailService,
  ) {}

  // REGISTER
  
  // REGISTER - SUPER_ADMIN CREATES ADMIN OR STAFF
  async register(registerDto: RegisterDto) {
    const { name, email, password, role } = registerDto;

    // Only ADMIN and STAFF can be created.
    if (role !== 'ADMIN' && role !== 'STAFF') {
      throw new BadRequestException(
        'Role must be ADMIN or STAFF',
      );
    }

    const existingUser = await this.userRepository.findOne({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException('Email already exists');
    }

    // Find the role from existing database records.
    const assignedRole =
      await this.userRepository.manager.findOne(Role, {
        where: {
          name: role as SystemRole,
        },
      });

    if (!assignedRole) {
      throw new BadRequestException(
        'Selected role is not configured',
      );
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const emailVerificationToken =
      randomBytes(32).toString('hex');

    const user = this.userRepository.create({
      name,
      email,
      password: hashedPassword,
      role: assignedRole,
      emailVerificationToken,
      emailVerificationExpires: new Date(
        Date.now() + 24 * 60 * 60 * 1000,
      ),
    });

    await this.userRepository.save(user);

    await this.mailService.sendVerificationEmail(
      user.email,
      emailVerificationToken,
    );

    return {
      message: 'Registration successful',
    };
  }

  // VERIFY EMAIL
  async verifyEmail(token: string) {
    if (!token || typeof token !== 'string') {
      throw new BadRequestException(
        'Verification token is required',
      );
    }

    const user = await this.userRepository.findOne({
      where: {
        emailVerificationToken: token,
      },
    });

    if (!user) {
      return {
        message: 'Invalid verification token',
      };
    }

    if (
      user.emailVerificationExpires &&
      user.emailVerificationExpires < new Date()
    ) {
      return {
        message: 'Verification token expired',
      };
    }

    user.emailVerified = true;
    user.emailVerificationToken = null;
    user.emailVerificationExpires = null;

    await this.userRepository.save(user);

    return {
      message: 'Email verified successfully',
    };
  }

  // RESEND VERIFICATION EMAIL
  async resendVerificationEmail(email: string) {
    const user = await this.userRepository.findOne({
      where: { email },
    });

    if (!user) {
      return {
        message: 'User not found',
      };
    }

    if (user.emailVerified) {
      return {
        message: 'Email already verified',
      };
    }

    const emailVerificationToken =
      randomBytes(32).toString('hex');

    user.emailVerificationToken = emailVerificationToken;

    user.emailVerificationExpires = new Date(
      Date.now() + 24 * 60 * 60 * 1000,
    );

    await this.userRepository.save(user);

    await this.mailService.sendVerificationEmail(
      user.email,
      emailVerificationToken,
    );

    return {
      message: 'Verification email sent',
    };
  }

    // ========================================
  // FORGOT PASSWORD
  // ========================================

  async forgotPassword(
    forgotPasswordDto: ForgotPasswordDto,
  ) {
    const email = forgotPasswordDto.email.trim();

    // Return the same response regardless of account existence.
    const response = {
      message:
        'If an eligible account exists, a password reset email will be sent.',
    };

    const resetToken =
      randomBytes(32).toString('hex');

    const resetTokenHash = createHash('sha256')
      .update(resetToken)
      .digest('hex');

    // Lock the user record to prevent concurrent token generation.
    const resetRequest =
      await this.userRepository.manager.transaction(
        async (manager) => {
          const user = await manager.findOne(User, {
            where: { email },
            lock: {
              mode: 'pessimistic_write',
            },
          });

          // Only active and verified accounts can reset passwords.
          if (
            !user ||
            !user.isActive ||
            !user.emailVerified
          ) {
            return null;
          }

          const now = Date.now();

          // Prevent repeated reset emails within the cooldown period.
          if (
            user.passwordResetToken &&
            user.passwordResetExpires
          ) {
            const issuedAt =
              user.passwordResetExpires.getTime() -
              this.PASSWORD_RESET_EXPIRY_MS;

            if (
              user.passwordResetExpires.getTime() > now &&
              now - issuedAt <
                this.PASSWORD_RESET_COOLDOWN_MS
            ) {
              return null;
            }
          }

          const expiresAt = new Date(
            now + this.PASSWORD_RESET_EXPIRY_MS,
          );

          // Update only password reset fields.
          await manager.update(
            User,
            { id: user.id },
            {
              passwordResetToken: resetTokenHash,
              passwordResetExpires: expiresAt,
            },
          );

          await this.writeSecurityAudit(
            manager,
            'PASSWORD_RESET_REQUESTED',
            user.id,
          );

          return {
            userId: user.id,
            email: user.email,
          };
        },
      );

    if (!resetRequest) {
      return response;
    }

    try {
      // Send the original token only through email.
      await this.mailService.sendPasswordResetEmail(
        resetRequest.email,
        resetToken,
      );
    } catch {
      // Never expose email delivery details or reset tokens.
      this.logger.error(
        'Password reset email delivery failed',
      );

      // Clear only the token generated by this request.
      // A newer token must not be accidentally removed.
      try {
        await this.userRepository.update(
          {
            id: resetRequest.userId,
            passwordResetToken: resetTokenHash,
          },
          {
            passwordResetToken: null,
            passwordResetExpires: null,
          },
        );
      } catch {
        this.logger.error(
          'Unable to clear failed password reset token',
        );
      }
    }

    return response;
  }

    // ========================================
  // RESET PASSWORD
  // ========================================

  async resetPassword(
    resetPasswordDto: ResetPasswordDto,
  ) {
    const { token, newPassword } = resetPasswordDto;

    if (
      typeof token !== 'string' ||
      !/^[a-f0-9]{64}$/.test(token)
    ) {
      throw new BadRequestException(
        'Invalid or expired reset token',
      );
    }

    // Additional protection against bcrypt password truncation.
    if (
      typeof newPassword !== 'string' ||
      Buffer.byteLength(newPassword, 'utf8') > 72
    ) {
      throw new BadRequestException(
        'Invalid new password',
      );
    }

    const resetTokenHash = createHash('sha256')
      .update(token)
      .digest('hex');

    await this.userRepository.manager.transaction(
      async (manager) => {
        // Lock the user record before validating the reset token.
        const user = await manager.findOne(User, {
          where: {
            passwordResetToken: resetTokenHash,
            passwordResetExpires: MoreThan(new Date()),
          },
          lock: {
            mode: 'pessimistic_write',
          },
        });

        if (
          !user ||
          !user.isActive ||
          !user.emailVerified ||
          !user.passwordResetExpires ||
          user.passwordResetExpires.getTime() <= Date.now()
        ) {
          throw new BadRequestException(
            'Invalid or expired reset token',
          );
        }

        // Prevent reusing the current password.
        const isSamePassword = await bcrypt.compare(
          newPassword,
          user.password,
        );

        if (isSamePassword) {
          throw new BadRequestException(
            'New password must be different from current password',
          );
        }

        // Securely hash the new password.
        const hashedPassword = await bcrypt.hash(
          newPassword,
          10,
        );

        // Recheck expiry and consume the token atomically.
        const updateResult = await manager.update(
          User,
          {
            id: user.id,
            passwordResetToken: resetTokenHash,
            passwordResetExpires: MoreThan(new Date()),
            isActive: true,
            emailVerified: true,
          },
          {
            password: hashedPassword,

            // Invalidate the reset token.
            passwordResetToken: null,
            passwordResetExpires: null,

            // Clear failed login attempts and account lockout.
            failedLoginAttempts: 0,
            lockedUntil: null,
          },
        );

        if (updateResult.affected !== 1) {
          throw new BadRequestException(
            'Invalid or expired reset token',
          );
        }

        // Invalidate all existing login sessions.
        const revokedSessions = await manager
          .createQueryBuilder()
          .delete()
          .from(UserSession)
          .where('userId = :userId', {
            userId: user.id,
          })
          .execute();

        // Record the security event without sensitive information.
        await this.writeSecurityAudit(
          manager,
          'PASSWORD_RESET',
          user.id,
          {
            metadata: {
              revokedSessions:
                revokedSessions.affected ?? 0,
            },
          },
        );
      },
    );

    return {
      message: 'Password reset successful',
    };
  }
  // CHANGE PASSWORD
  async changePassword(
    userId: string,
    changePasswordDto: ChangePasswordDto,
  ) {
    const {
      currentPassword,
      newPassword,
    } = changePasswordDto;

    // Find currently authenticated user
    const user = await this.userRepository.findOne({
      where: {
        id: userId,
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException(
        'User not found or inactive',
      );
    }

    // Verify current password
    const isCurrentPasswordValid =
      await bcrypt.compare(
        currentPassword,
        user.password,
      );

    if (!isCurrentPasswordValid) {
      throw new UnauthorizedException(
        'Current password is incorrect',
      );
    }

    // Prevent reusing the same password
    const isSamePassword = await bcrypt.compare(
      newPassword,
      user.password,
    );

    if (isSamePassword) {
      throw new BadRequestException(
        'New password must be different from current password',
      );
    }

    // Hash new password
    const hashedPassword = await bcrypt.hash(
      newPassword,
      10,
    );

    // Update password and revoke refresh sessions
    await this.userRepository.manager.transaction(
      async (manager) => {
        user.password = hashedPassword;

        // Invalidate any pending password reset
        user.passwordResetToken = null;
        user.passwordResetExpires = null;

        await manager.save(User, user);

        // Invalidate all existing refresh sessions
        await manager
          .createQueryBuilder()
          .delete()
          .from(UserSession)
          .where('userId = :userId', {
            userId: user.id,
          })
          .execute();

        await this.writeSecurityAudit(manager, 'PASSWORD_CHANGED', user.id);
      },
    );

    return {
      message: 'Password changed successfully',
    };
  }

  // LOGIN WITH TEMPORARY ACCOUNT LOCKOUT AND AUDIT LOGGING
  async login(
    loginDto: LoginDto,
    sessionInfo?: {
      ipAddress?: string;
      userAgent?: string;
    },
  ) {
    const { email, password } = loginDto;
    const maxFailedAttempts = 5;
    const lockDurationMs = 15 * 60 * 1000;

    // The audit record and account/session changes share a transaction.
    // Return an outcome instead of throwing inside the transaction so
    // rejected logins and their audit records are committed.
    const outcome = await this.userRepository.manager.transaction(
      async (manager) => {
        const writeAudit = async (
          eventType: string,
          userId: string | null,
          metadata: Record<string, string | number | boolean | null> | null = null,
        ) => {
          await manager.insert(AuthAuditLog, {
            eventType,
            userId,
            ipAddress: sessionInfo?.ipAddress ?? null,
            userAgent: sessionInfo?.userAgent ?? null,
            metadata,
          });
        };

        const user = await manager.findOne(User, {
          where: { email },
          lock: { mode: 'pessimistic_write' },
        });

        if (!user || !user.isActive) {
          await writeAudit('LOGIN_FAILED', user?.id ?? null, {
            reason: 'invalid_credentials',
          });
          return { status: 'invalid' as const };
        }

        // Keep the existing email verification requirement and response.
        if (!user.emailVerified) {
          await writeAudit('LOGIN_FAILED', user.id, {
            reason: 'email_unverified',
          });
          return { status: 'unverified' as const };
        }

        const now = new Date();
        if (user.lockedUntil && user.lockedUntil > now) {
          await writeAudit('LOGIN_FAILED', user.id, {
            reason: 'account_locked',
          });
          return { status: 'invalid' as const };
        }

        const isPasswordValid = await bcrypt.compare(
          password,
          user.password,
        );

        if (!isPasswordValid) {
          const previousAttempts =
            user.lockedUntil && user.lockedUntil <= now
              ? 0
              : user.failedLoginAttempts ?? 0;

          user.failedLoginAttempts = previousAttempts + 1;
          user.lockedUntil =
            user.failedLoginAttempts >= maxFailedAttempts
              ? new Date(Date.now() + lockDurationMs)
              : null;

          await manager.save(User, user);
          await writeAudit('LOGIN_FAILED', user.id, {
            reason: 'invalid_credentials',
            failedAttempts: user.failedLoginAttempts,
          });

          if (user.lockedUntil) {
            await writeAudit('ACCOUNT_LOCKED', user.id, {
              failedAttempts: user.failedLoginAttempts,
              lockDurationMinutes: 15,
            });
          }
          return { status: 'invalid' as const };
        }

        // Successful login resets the counter and creates a session.
        user.failedLoginAttempts = 0;
        user.lockedUntil = null;
        await manager.save(User, user);

        const { refreshToken, refreshTokenHash } =
          this.generateRefreshToken();

        const session = manager.create(UserSession, {
          user,
          refreshTokenHash,
          ipAddress: sessionInfo?.ipAddress,
          userAgent: sessionInfo?.userAgent,
          expiresAt: new Date(
            Date.now() + 7 * 24 * 60 * 60 * 1000,
          ),
        });
        await manager.save(UserSession, session);

        await writeAudit('LOGIN_SUCCESS', user.id, {
          sessionId: session.id,
        });

        return {
          status: 'success' as const,
          userId: user.id,
          userEmail: user.email,
          sessionId: session.id,
          refreshToken,
        };
      },
    );

    if (outcome.status === 'unverified') {
      throw new UnauthorizedException('Please verify your email first');
    }

    if (outcome.status !== 'success') {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Link the access token to the persisted session, as before.
    const accessToken = this.jwtService.sign({
      sub: outcome.userId,
      email: outcome.userEmail,
      sid: outcome.sessionId,
    });

    return {
      accessToken,
      refreshToken: outcome.refreshToken,
    };
  }

  // REFRESH TOKEN WITH IMMEDIATELY PREVIOUS TOKEN REUSE DETECTION
  async refresh(refreshTokenDto: RefreshTokenDto) {
    const { refreshToken } = refreshTokenDto;

    const refreshTokenHash = createHash('sha256')
      .update(refreshToken)
      .digest('hex');

    const session = await this.userSessionRepository.findOne({
      where: { refreshTokenHash },
      relations: { user: true },
    });

    if (!session) {
      // A token that was just rotated might have been stolen or replayed.
      // Revoke only the matching session, not the user's other devices.
      await this.revokeIfPreviousRefreshTokenReused(refreshTokenHash);
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (session.expiresAt <= new Date()) {
      await this.userSessionRepository.remove(session);
      throw new UnauthorizedException('Refresh token expired');
    }

    const user = session.user;

    if (!session.isActive || !user || !user.isActive || !user.emailVerified) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const {
      refreshToken: newRefreshToken,
      refreshTokenHash: newRefreshTokenHash,
    } = this.generateRefreshToken();

    // Atomically rotate the refresh token within the same session.
    // Recording the old hash lets us detect its next reuse.
    // The old-hash condition ensures concurrent requests can't both rotate.
    const result = await this.userSessionRepository
      .createQueryBuilder()
      .update(UserSession)
      .set({
        previousRefreshTokenHash: refreshTokenHash,
        refreshTokenHash: newRefreshTokenHash,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      })
      .where('id = :sessionId', { sessionId: session.id })
      .andWhere('refreshTokenHash = :oldHash', {
        oldHash: refreshTokenHash,
      })
      .andWhere('isActive = :isActive', { isActive: true })
      .andWhere('expiresAt > :now', { now: new Date() })
      .execute();

    if (result.affected !== 1) {
      // Another concurrent request may have rotated this token first.
      await this.revokeIfPreviousRefreshTokenReused(refreshTokenHash);
      throw new UnauthorizedException('Invalid refresh token');
    }

    const accessToken = this.jwtService.sign({
      sub: user.id,
      email: user.email,
      sid: session.id,
    });

    return {
      accessToken,
      refreshToken: newRefreshToken,
    };
  }

  // READ-ONLY ADMIN SESSION VALIDATION (DOES NOT ROTATE REFRESH TOKEN)
  async validateAdminRefreshSession(refreshToken: string) {
    if (
      typeof refreshToken !== 'string' ||
      !refreshToken ||
      refreshToken.length > 1024
    ) {
      throw new UnauthorizedException('Invalid session');
    }

    const refreshTokenHash = createHash('sha256')
      .update(refreshToken)
      .digest('hex');

    const session = await this.userSessionRepository.findOne({
      where: { refreshTokenHash },
      relations: { user: { role: true } },
    });

    const user = session?.user;
    const role = user?.role?.name;

    if (
      !session ||
      !session.isActive ||
      session.expiresAt <= new Date() ||
      !user ||
      !user.isActive ||
      !user.emailVerified ||
      !role ||
      !['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(role)
    ) {
      throw new UnauthorizedException('Invalid session');
    }

    // Only return safe user information, never the refresh token or hash.
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role,
    };
  }

  // REVOKE SESSION WHEN ITS IMMEDIATELY PREVIOUS TOKEN IS REUSED
  private async revokeIfPreviousRefreshTokenReused(tokenHash: string) {
    await this.userSessionRepository.manager.transaction(async (manager) => {
      const session = await manager.findOne(UserSession, {
        where: { previousRefreshTokenHash: tokenHash },
        relations: { user: true },
      });

      if (!session) {
        return;
      }

      // Recheck the prior-token hash to avoid revoking an unrelated session
      // if another refresh changed it before this delete.
      const result = await manager
        .createQueryBuilder()
        .delete()
        .from(UserSession)
        .where('id = :id', { id: session.id })
        .andWhere('previousRefreshTokenHash = :tokenHash', { tokenHash })
        .execute();

      if (result.affected === 1) {
        await this.writeSecurityAudit(
          manager,
          'REFRESH_TOKEN_REUSE_DETECTED',
          session.user?.id ?? null,
          {
            ipAddress: session.ipAddress ?? null,
            userAgent: session.userAgent ?? null,
            metadata: { sessionId: session.id },
          },
        );
      }
    });
  }

  // LOGOUT
  async logout(logoutDto: LogoutDto) {
    const { refreshToken } = logoutDto;

    const refreshTokenHash = createHash('sha256')
      .update(refreshToken)
      .digest('hex');

    await this.userSessionRepository.manager.transaction(async (manager) => {
      const session = await manager.findOne(UserSession, {
        where: { refreshTokenHash },
        relations: { user: true },
      });

      if (!session) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      await manager.remove(UserSession, session);
      await this.writeSecurityAudit(manager, 'LOGOUT', session.user.id, {
        ipAddress: session.ipAddress ?? null,
        userAgent: session.userAgent ?? null,
        metadata: { sessionId: session.id },
      });
    });

    return {
      message: 'Logout successful',
    };
  }

  // LIST ACTIVE SESSIONS FOR THE AUTHENTICATED USER
  async getActiveSessions(userId: string) {
    const sessions = await this.userSessionRepository.find({
      where: {
        user: { id: userId },
        isActive: true,
        expiresAt: MoreThan(new Date()),
      },
      order: { createdAt: 'DESC' },
    });

    // Only expose safe session metadata, never refreshTokenHash.
    return sessions.map((session) => ({
      id: session.id,
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
      isActive: session.isActive,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      expiresAt: session.expiresAt,
    }));
  }

  // REVOKE A SPECIFIC SESSION OWNED BY THE AUTHENTICATED USER
  async revokeSession(userId: string, sessionId: string) {
    await this.userSessionRepository.manager.transaction(async (manager) => {
      const session = await manager.findOne(UserSession, {
        where: {
          id: sessionId,
          user: { id: userId },
        },
      });

      if (!session) {
        throw new NotFoundException('Session not found');
      }

      await manager.remove(UserSession, session);
      await this.writeSecurityAudit(manager, 'SESSION_REVOKED', userId, {
        metadata: { sessionId },
      });
    });

    return {
      message: 'Session revoked successfully',
    };
  }

  // LOG OUT THE AUTHENTICATED USER FROM ALL DEVICES
  async logoutAll(userId: string) {
    await this.userSessionRepository.manager.transaction(async (manager) => {
      const result = await manager
        .createQueryBuilder()
        .delete()
        .from(UserSession)
        .where('userId = :userId', { userId })
        .execute();

      await this.writeSecurityAudit(manager, 'LOGOUT_ALL', userId, {
        metadata: { revokedSessions: result.affected ?? 0 },
      });
    });

    return {
      message: 'Logged out from all devices successfully',
    };
  }

  // SAVE SECURITY AUDIT RECORD IN THE SAME TRANSACTION AS THE ACTION
  private async writeSecurityAudit(
    manager: EntityManager,
    eventType: string,
    userId: string | null,
    details?: {
      ipAddress?: string | null;
      userAgent?: string | null;
      metadata?: Record<string, string | number | boolean | null> | null;
    },
  ) {
    await manager.insert(AuthAuditLog, {
      eventType,
      userId,
      ipAddress: details?.ipAddress ?? null,
      userAgent: details?.userAgent ?? null,
      metadata: details?.metadata ?? null,
    });
  }

  // GENERATE REFRESH TOKEN
  private generateRefreshToken() {
    const refreshToken =
      randomBytes(64).toString('hex');

    const refreshTokenHash = createHash('sha256')
      .update(refreshToken)
      .digest('hex');

    return {
      refreshToken,
      refreshTokenHash,
    };
  }
}
