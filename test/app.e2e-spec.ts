import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ThrottlerGuard } from '@nestjs/throttler';
import { DataSource, Repository } from 'typeorm';
import { randomUUID, createHash } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { User } from './../src/modules/user/entities/user.entity';
import { UserSession } from './../src/modules/auth/entities/user-session.entity';
import { AuthAuditLog } from './../src/modules/auth/entities/auth-audit-log.entity';
import { MailService } from './../src/modules/mail/mail.service';

describe('Authentication (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let userRepository: Repository<User>;
  let sessionRepository: Repository<UserSession>;
  let jwtService: JwtService;

  let testUser: User;
  let activeSession: UserSession;
  let revokedSession: UserSession;
  let expiredSession: UserSession;
  const lifecycleUsers: User[] = [];
  const loginPassword = 'TestPassword#2026';
  const newPassword = 'ChangedPassword#2026';
  const mailServiceMock = {
    sendVerificationEmail: jest.fn().mockResolvedValue(undefined),
    sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined),
  };

  const registerTestUser = async (): Promise<User> => {
    const email = `e2e-register-${randomUUID()}@example.com`;
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'E2E Registration Test User', email, password: loginPassword })
      .expect(201);

    expect(response.body.message).toBe('Registration successful');
    const user = await userRepository.findOneByOrFail({ email });
    lifecycleUsers.push(user);
    return user;
  };

  const createLoginUser = async (): Promise<User> => {
    const user = await userRepository.save(
      userRepository.create({
        name: 'E2E Login Test User',
        email: `e2e-login-${randomUUID()}@example.com`,
        password: await bcrypt.hash(loginPassword, 10),
        isActive: true,
        emailVerified: true,
      }),
    );
    lifecycleUsers.push(user);
    return user;
  };

  const loginAs = (user: User, password = loginPassword) =>
    request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: user.email, password });

  const tokenForSession = (sessionId: string): string =>
    jwtService.sign(
      { sub: testUser.id, sid: sessionId },
      { expiresIn: '15m' },
    );

  beforeAll(async () => {
    // Do not initialize or write to the database if the E2E target is not explicit.
    if (process.env.DATABASE_NAME !== 'auth_migration_test') {
      throw new Error(
        'E2E tests must run with DATABASE_NAME=auth_migration_test',
      );
    }

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      // Isolate account-lockout tests from the independent IP rate limiter.
      // Production rate limiting remains enabled; test it separately.
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      // Test email-related APIs without sending real SMTP messages.
      .overrideProvider(MailService)
      .useValue(mailServiceMock)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    dataSource = app.get(DataSource);
    const [{ database_name: actualDatabase }] = await dataSource.query(
      'SELECT current_database() AS database_name',
    );

    if (actualDatabase !== 'auth_migration_test') {
      throw new Error(`Refusing E2E writes to database: ${actualDatabase}`);
    }

    userRepository = dataSource.getRepository(User);
    sessionRepository = dataSource.getRepository(UserSession);

    const secret = app.get(ConfigService).get<string>('JWT_SECRET');
    if (!secret) {
      throw new Error('JWT_SECRET is required for E2E tests');
    }
    jwtService = new JwtService({ secret });

    testUser = await userRepository.save(
      userRepository.create({
        name: 'E2E Session Test User',
        email: `e2e-${randomUUID()}@example.com`,
        password: 'not-a-real-login-password',
        isActive: true,
        emailVerified: true,
      }),
    );

    const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);

    activeSession = await sessionRepository.save(
      sessionRepository.create({
        user: testUser,
        refreshTokenHash: 'e2e-active-session-placeholder',
        isActive: true,
        expiresAt: nextWeek,
      }),
    );

    revokedSession = await sessionRepository.save(
      sessionRepository.create({
        user: testUser,
        refreshTokenHash: 'e2e-revoked-session-placeholder',
        isActive: false,
        expiresAt: nextWeek,
      }),
    );

    expiredSession = await sessionRepository.save(
      sessionRepository.create({
        user: testUser,
        refreshTokenHash: 'e2e-expired-session-placeholder',
        isActive: true,
        expiresAt: yesterday,
      }),
    );
  });

  afterAll(async () => {
    try {
      // Only clean up this test's records, and only in the test database.
      if (dataSource?.isInitialized && testUser?.id) {
        const [{ database_name: actualDatabase }] = await dataSource.query(
          'SELECT current_database() AS database_name',
        );
        if (actualDatabase === 'auth_migration_test') {
          const userIds = [testUser.id, ...lifecycleUsers.map((user) => user.id)];

          // Login/logout/refresh write audit logs. Remove only the users' test logs.
          await dataSource
            .createQueryBuilder()
            .delete()
            .from(AuthAuditLog)
            .where('\"userId\" IN (:...userIds)', { userIds })
            .execute();

          // Sessions cascade on user deletion; delete explicitly for clarity.
          await dataSource
            .createQueryBuilder()
            .delete()
            .from(UserSession)
            .where('\"userId\" IN (:...userIds)', { userIds })
            .execute();

          await userRepository.delete(userIds);
        }
      }
    } finally {
      if (app) {
        await app.close();
      }
    }
  });

  describe('Protected Routes', () => {
    it('GET /auth/profile should return 401 without an access token', async () => {
      await request(app.getHttpServer())
        .get('/auth/profile')
        .expect(401);
    });

    it('GET /auth/profile should return 401 with an invalid JWT', async () => {
      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', 'Bearer invalid.jwt.token')
        .expect(401);
    });

    it('GET /auth/profile should return 401 with an expired JWT', async () => {
      const expiredToken = jwtService.sign(
        { sub: testUser.id, sid: activeSession.id },
        { expiresIn: -60 },
      );

      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(401);
    });

    it('GET /auth/profile should return 401 with a JWT signed using the wrong secret', async () => {
      const wrongSecretJwt = new JwtService({
        secret: 'intentionally-incorrect-test-secret',
      });
      const token = wrongSecretJwt.sign(
        { sub: testUser.id, sid: activeSession.id },
        { expiresIn: '15m' },
      );

      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    });

    it('GET /auth/profile should return 200 with a valid JWT and active session', async () => {
      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${tokenForSession(activeSession.id)}`)
        .expect(200);
    });

    it('GET /auth/profile should return 401 for a revoked session', async () => {
      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${tokenForSession(revokedSession.id)}`)
        .expect(401);
    });

    it('GET /auth/profile should return 401 for an expired session', async () => {
      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${tokenForSession(expiredSession.id)}`)
        .expect(401);
    });

    it('GET /auth/profile should return 401 for a nonexistent session', async () => {
      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${tokenForSession(randomUUID())}`)
        .expect(401);
    });
  });

  describe('Login and Refresh Token Lifecycle', () => {
    it('POST /auth/login should issue access and refresh tokens for correct credentials', async () => {
      const user = await createLoginUser();
      const response = await loginAs(user).expect(201);

      expect(response.body).toEqual({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
      });

      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${response.body.accessToken}`)
        .expect(200);
    });

    it('POST /auth/login should reject an incorrect password', async () => {
      const user = await createLoginUser();
      await loginAs(user, 'DefinitelyWrongPassword#1').expect(401);

      const updated = await userRepository.findOneByOrFail({ id: user.id });
      expect(updated.failedLoginAttempts).toBe(1);
    });

    it('POST /auth/refresh should rotate refresh tokens and retain the session', async () => {
      const user = await createLoginUser();
      const loggedIn = await loginAs(user).expect(201);
      const oldRefreshToken: string = loggedIn.body.refreshToken;

      const refreshed = await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: oldRefreshToken })
        .expect(201);

      expect(refreshed.body.accessToken).toEqual(expect.any(String));
      expect(refreshed.body.refreshToken).toEqual(expect.any(String));
      expect(refreshed.body.refreshToken).not.toBe(oldRefreshToken);

      // A successful rotation preserves the existing session ID.
      const sessions = await sessionRepository.find({
        where: { user: { id: user.id } },
      });
      expect(sessions).toHaveLength(1);

      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${refreshed.body.accessToken}`)
        .expect(200);
    });

    it('POST /auth/refresh should reject a reused rotated token and revoke its session', async () => {
      const user = await createLoginUser();
      const loggedIn = await loginAs(user).expect(201);
      const oldRefreshToken: string = loggedIn.body.refreshToken;

      const refreshed = await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: oldRefreshToken })
        .expect(201);

      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: oldRefreshToken })
        .expect(401);

      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${refreshed.body.accessToken}`)
        .expect(401);

      expect(
        await sessionRepository.count({ where: { user: { id: user.id } } }),
      ).toBe(0);
    });

    it('POST /auth/logout should invalidate the current session and access token', async () => {
      const user = await createLoginUser();
      const loggedIn = await loginAs(user).expect(201);

      const response = await request(app.getHttpServer())
        .post('/auth/logout')
        .send({ refreshToken: loggedIn.body.refreshToken })
        .expect(201);

      expect(response.body.message).toBe('Logout successful');

      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${loggedIn.body.accessToken}`)
        .expect(401);
    });
  });


  describe('Advanced Account and Session Security', () => {
    it('locks the account after 5 incorrect passwords and rejects the correct password while locked', async () => {
      const user = await createLoginUser();

      for (let attempt = 1; attempt <= 5; attempt++) {
        await loginAs(user, 'IncorrectPassword#2026').expect(401);
      }

      const lockedUser = await userRepository.findOneByOrFail({ id: user.id });
      expect(lockedUser.failedLoginAttempts).toBe(5);
      expect(lockedUser.lockedUntil).toBeInstanceOf(Date);
      expect(lockedUser.lockedUntil!.getTime()).toBeGreaterThan(Date.now());

      await loginAs(user).expect(401);
      expect(
        await sessionRepository.count({ where: { user: { id: user.id } } }),
      ).toBe(0);

      const lockEvents = await dataSource.getRepository(AuthAuditLog).count({
        where: { userId: user.id, eventType: 'ACCOUNT_LOCKED' },
      });
      expect(lockEvents).toBe(1);
    });

    it('allows login after the lock expires and resets failed attempts', async () => {
      const user = await createLoginUser();
      await userRepository.update(user.id, {
        failedLoginAttempts: 5,
        lockedUntil: new Date(Date.now() - 60_000),
      });

      const login = await loginAs(user).expect(201);
      expect(login.body.accessToken).toEqual(expect.any(String));

      const updated = await userRepository.findOneByOrFail({ id: user.id });
      expect(updated.failedLoginAttempts).toBe(0);
      expect(updated.lockedUntil).toBeNull();
    });

    it('logout-all invalidates all the users sessions and access tokens', async () => {
      const user = await createLoginUser();
      const first = await loginAs(user).expect(201);
      const second = await loginAs(user).expect(201);

      const response = await request(app.getHttpServer())
        .post('/auth/logout-all')
        .set('Authorization', `Bearer ${first.body.accessToken}`)
        .expect(201);
      expect(response.body.message).toBe('Logged out from all devices successfully');

      for (const token of [first.body.accessToken, second.body.accessToken]) {
        await request(app.getHttpServer())
          .get('/auth/profile')
          .set('Authorization', `Bearer ${token}`)
          .expect(401);
      }
      expect(
        await sessionRepository.count({ where: { user: { id: user.id } } }),
      ).toBe(0);
    });

    it('lists the current users active sessions without exposing refresh hashes', async () => {
      const user = await createLoginUser();
      const first = await loginAs(user).expect(201);
      await loginAs(user).expect(201);

      const response = await request(app.getHttpServer())
        .get('/auth/sessions')
        .set('Authorization', `Bearer ${first.body.accessToken}`)
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body).toHaveLength(2);
      for (const session of response.body) {
        expect(session.id).toEqual(expect.any(String));
        expect(session.isActive).toBe(true);
        expect(session).not.toHaveProperty('refreshTokenHash');
        expect(session).not.toHaveProperty('previousRefreshTokenHash');
      }
    });

    it('revokes a selected session without revoking the users other session', async () => {
      const user = await createLoginUser();
      const first = await loginAs(user).expect(201);
      const second = await loginAs(user).expect(201);

      const firstSessions = await sessionRepository.find({
        where: { user: { id: user.id } },
        order: { createdAt: 'ASC' },
      });
      expect(firstSessions).toHaveLength(2);

      // Identify the session ID from the first access token, not DB sort order.
      const firstPayload = jwtService.decode(first.body.accessToken) as { sid: string };
      const secondPayload = jwtService.decode(second.body.accessToken) as { sid: string };
      expect(firstPayload.sid).not.toBe(secondPayload.sid);

      const response = await request(app.getHttpServer())
        .delete(`/auth/sessions/${secondPayload.sid}`)
        .set('Authorization', `Bearer ${first.body.accessToken}`)
        .expect(200);
      expect(response.body.message).toBe('Session revoked successfully');

      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${second.body.accessToken}`)
        .expect(401);
      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${first.body.accessToken}`)
        .expect(200);
    });

    it('prevents one user from revoking another users session', async () => {
      const owner = await createLoginUser();
      const other = await createLoginUser();
      const ownerLogin = await loginAs(owner).expect(201);
      const otherLogin = await loginAs(other).expect(201);
      const otherPayload = jwtService.decode(otherLogin.body.accessToken) as { sid: string };

      await request(app.getHttpServer())
        .delete(`/auth/sessions/${otherPayload.sid}`)
        .set('Authorization', `Bearer ${ownerLogin.body.accessToken}`)
        .expect(404);

      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${otherLogin.body.accessToken}`)
        .expect(200);
    });

    it('records successful and failed login security audit events', async () => {
      const user = await createLoginUser();
      await loginAs(user, 'IncorrectPassword#2026').expect(401);
      await loginAs(user).expect(201);

      const logs = await dataSource.getRepository(AuthAuditLog).find({
        where: { userId: user.id },
      });
      const eventTypes = logs.map((entry) => entry.eventType);
      expect(eventTypes).toContain('LOGIN_FAILED');
      expect(eventTypes).toContain('LOGIN_SUCCESS');
    });
  });


  describe('Registration, Email Verification, and Password Security', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('registers a user with a hashed password and sends a verification email', async () => {
      const user = await registerTestUser();

      expect(user.emailVerified).toBe(false);
      expect(user.emailVerificationToken).toEqual(expect.any(String));
      expect(await bcrypt.compare(loginPassword, user.password)).toBe(true);
      expect(mailServiceMock.sendVerificationEmail).toHaveBeenCalledWith(
        user.email,
        user.emailVerificationToken,
      );
      await loginAs(user).expect(401);
    });

    it('rejects registration with an existing email', async () => {
      const user = await createLoginUser();
      await request(app.getHttpServer())
        .post('/auth/register')
        .send({ name: 'Duplicate User', email: user.email, password: loginPassword })
        .expect(409);
      expect(mailServiceMock.sendVerificationEmail).not.toHaveBeenCalled();
    });

    it('verifies a valid email token and permits login afterward', async () => {
      const user = await registerTestUser();
      const token = user.emailVerificationToken;
      expect(token).toEqual(expect.any(String));

      const response = await request(app.getHttpServer())
        .get('/auth/verify-email')
        .query({ token })
        .expect(200);
      expect(response.body.message).toBe('Email verified successfully');

      const verified = await userRepository.findOneByOrFail({ id: user.id });
      expect(verified.emailVerified).toBe(true);
      expect(verified.emailVerificationToken).toBeNull();
      await loginAs(verified).expect(201);
    });

    it('does not verify an expired email token', async () => {
      const user = await registerTestUser();
      const token = user.emailVerificationToken;
      await userRepository.update(user.id, {
        emailVerificationExpires: new Date(Date.now() - 60_000),
      });

      const response = await request(app.getHttpServer())
        .get('/auth/verify-email')
        .query({ token })
        .expect(200);
      expect(response.body.message).toBe('Verification token expired');
      expect((await userRepository.findOneByOrFail({ id: user.id })).emailVerified).toBe(false);
    });

    it('returns a generic forgot-password response for an unknown email', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ email: `no-such-e2e-${randomUUID()}@example.com` })
        .expect(201);
      expect(response.body.message).toBe(
        'If this email is registered, a password reset email has been sent',
      );
      expect(mailServiceMock.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('resets a password with the emailed token and invalidates prior sessions', async () => {
      const user = await createLoginUser();
      const loggedIn = await loginAs(user).expect(201);

      await request(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ email: user.email })
        .expect(201);
      expect(mailServiceMock.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
      const [mailTo, resetToken] = mailServiceMock.sendPasswordResetEmail.mock.calls[0];
      expect(mailTo).toBe(user.email);
      expect(resetToken).toEqual(expect.any(String));

      const before = await userRepository.findOneByOrFail({ id: user.id });
      expect(before.passwordResetToken).toBe(
        createHash('sha256').update(resetToken).digest('hex'),
      );
      expect(before.passwordResetToken).not.toBe(resetToken);

      const response = await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token: resetToken, newPassword })
        .expect(201);
      expect(response.body.message).toBe('Password reset successful');

      const updated = await userRepository.findOneByOrFail({ id: user.id });
      expect(await bcrypt.compare(newPassword, updated.password)).toBe(true);
      expect(updated.passwordResetToken).toBeNull();
      expect(await sessionRepository.count({ where: { user: { id: user.id } } })).toBe(0);
      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${loggedIn.body.accessToken}`)
        .expect(401);
      await loginAs(user).expect(401);
      await loginAs(user, newPassword).expect(201);

      await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token: resetToken, newPassword })
        .expect(400);
    });

    it('rejects an expired password reset token', async () => {
      const user = await createLoginUser();
      const token = randomUUID();
      await userRepository.update(user.id, {
        passwordResetToken: createHash('sha256').update(token).digest('hex'),
        passwordResetExpires: new Date(Date.now() - 60_000),
      });
      await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token, newPassword })
        .expect(400);
      const unchanged = await userRepository.findOneByOrFail({ id: user.id });
      expect(await bcrypt.compare(loginPassword, unchanged.password)).toBe(true);
    });

    it('requires the current password, changes it, and invalidates existing sessions', async () => {
      const user = await createLoginUser();
      const loggedIn = await loginAs(user).expect(201);
      await request(app.getHttpServer())
        .post('/auth/change-password')
        .set('Authorization', `Bearer ${loggedIn.body.accessToken}`)
        .send({ currentPassword: 'WrongCurrentPassword#2026', newPassword })
        .expect(401);

      const response = await request(app.getHttpServer())
        .post('/auth/change-password')
        .set('Authorization', `Bearer ${loggedIn.body.accessToken}`)
        .send({ currentPassword: loginPassword, newPassword })
        .expect(201);
      expect(response.body.message).toBe('Password changed successfully');

      await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${loggedIn.body.accessToken}`)
        .expect(401);
      expect(await sessionRepository.count({ where: { user: { id: user.id } } })).toBe(0);
      await loginAs(user).expect(401);
      await loginAs(user, newPassword).expect(201);

      const events = await dataSource.getRepository(AuthAuditLog).find({
        where: { userId: user.id, eventType: 'PASSWORD_CHANGED' },
      });
      expect(events).toHaveLength(1);
    });
  });

});
