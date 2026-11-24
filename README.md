# Reusable Authentication Backend

NestJS + PostgreSQL authentication backend with JWT access tokens, session-backed refresh tokens, email verification, password recovery, permission management, and security audit logs.

> **Integration scope:** This repository is a working standalone backend and a starting point for reuse. `AuthModule` is **not yet a self-contained published package**: it depends on the local `UserModule`, `MailModule`, entities, configuration, shared `Public` decorator, and the application's global guard and TypeORM setup.

## Requirements

- Node.js compatible with NestJS 11
- PostgreSQL with permission to enable the `uuid-ossp` extension
- SMTP account for verification and password-reset emails
- npm

## Project layout

```text
src/
  common/decorators/public.decorator.ts
  config/env.validation.ts
  config/jwt.config.ts
  database/data-source.ts
  database/migrations/1794665114895-InitialSchema.ts
  modules/
    auth/       # Controller, service, DTOs, sessions, audit logs, JWT guard/strategy
    user/       # User entity and user service
    mail/       # SMTP integration and email templates
    permission/ # Permission and permission-group entities and API
  app.module.ts
  main.ts
```

## Local setup

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Create a `.env` file in the project root. **Never commit real credentials or tokens.**

   ```dotenv
   NODE_ENV=development
   PORT=3000

   DATABASE_HOST=localhost
   DATABASE_PORT=5432
   DATABASE_USER=postgres
   DATABASE_PASSWORD=replace_with_your_database_password
   DATABASE_NAME=auth

   JWT_SECRET=replace_with_a_long_cryptographically_random_secret
   JWT_EXPIRES_IN=15m

   MAIL_HOST=smtp.gmail.com
   MAIL_PORT=587
   MAIL_USER=your_mail_account@example.com
   MAIL_PASSWORD=replace_with_your_smtp_app_password
   MAIL_FROM=your_mail_account@example.com

   AUTH_FRONTEND_URL=http://localhost:3001
   CORS_ORIGINS=http://localhost:3001
   # ENABLE_SWAGGER=false
   ```

   For production, use strong unique secrets, HTTPS frontend URLs, appropriately restricted CORS, and a production SMTP provider. `CORS_ORIGINS` is required when `NODE_ENV=production`.

3. Set up the database. For a **new, empty** database, run the existing initial migration:

   ```powershell
   npm run migration:show
   npm run migration:run
   ```

   **Do not run the initial `CREATE TABLE` migration against an existing database that already contains these tables.** Existing installations need schema verification and a carefully recorded migration baseline. The original development database in this project has already been baselined using `--fake`; do not repeat blindly. TypeORM application startup has `synchronize: false`.

4. Build and start:

   ```powershell
   npm run build
   npm run start:dev
   ```

5. In development, view Swagger at `http://localhost:3000/api`. Swagger is disabled by default in production unless `ENABLE_SWAGGER=true`.

## Authentication endpoints

| Method | Endpoint | Purpose | Access |
| --- | --- | --- | --- |
| POST | `/auth/register` | Register account; sends verification email | Public |
| GET | `/auth/verify-email?token=...` | Verify email token | Public |
| POST | `/auth/resend-verification` | Resend verification email | Public |
| POST | `/auth/login` | Login and issue access/refresh tokens | Public, rate-limited |
| POST | `/auth/refresh` | Rotate refresh token | Public |
| POST | `/auth/logout` | Revoke session by refresh token | Public |
| POST | `/auth/forgot-password` | Request password reset email | Public |
| POST | `/auth/reset-password` | Reset password using token | Public |
| POST | `/auth/change-password` | Change password and revoke sessions | JWT required |
| POST | `/auth/logout-all` | Revoke all of current user's sessions | JWT required |
| GET | `/auth/profile` | Verify protected route access | JWT required |
| GET | `/auth/session` | Read current user/session-related response | JWT required |
| GET | `/auth/sessions` | List current user's active sessions | JWT required |
| DELETE | `/auth/sessions/:id` | Revoke a session owned by current user | JWT required |

Permission routes are under `/permission` and `/permission/groups`. Refer to the controller and Swagger documentation for request shapes.

The login response contains `accessToken` and `refreshToken`. Send access tokens via `Authorization: Bearer <accessToken>`. Refresh tokens are opaque secrets and should be stored securely. The backend persists their SHA-256 hashes, not raw refresh tokens.

## Frontend integration

Verification emails link to the configured frontend origin, such as:

`http://localhost:3001/verify-email?token=...`

The frontend page must read the token and call `GET /auth/verify-email?token=...` on the backend. The frontend's password-reset page must submit `POST /auth/reset-password` with a `token` and `newPassword`. **These frontend pages are not part of this backend repository.**

Configure `AUTH_FRONTEND_URL` for the frontend origin (without a trailing slash, if using the supplied email template) and `CORS_ORIGINS` for allowed browser origins. Confirm the actual URL construction in `src/modules/mail/mail.service.ts` when integrating with a new frontend.

## Automated tests

The project has 28 previously passing E2E tests covering JWT/session access, login, refresh-token rotation/reuse, logout, account lockout, session management, audit logs, registration, verification, and password flows. The E2E suite writes temporary records, so **only run it against the isolated test database** `auth_migration_test`.

In **VS Code PowerShell**:

```powershell
$env:DATABASE_NAME = 'auth_migration_test'
try {
    npm run test:e2e
}
finally {
    Remove-Item Env:DATABASE_NAME -ErrorAction SilentlyContinue
}
```

The suite explicitly checks the database name before writes. It overrides the login throttling guard for account-lockout isolation; actual throttling was independently verified to return HTTP 429 after five requests in a one-minute window.

## Migration commands

```powershell
npm run migration:show
npm run migration:generate -- src/database/migrations/DescriptiveChangeName
npm run migration:run
npm run migration:revert
```

**Caution:** These commands use `DATABASE_NAME` from the environment (or `.env`). Always check the target database and back up valuable data before schema changes. `migration:revert` for the initial migration drops the application tables and their data. Never run it casually against a populated database. Generate new migrations against an appropriate development database and inspect them before applying.

## Reusing this code in another NestJS project

1. Copy or package the `auth`, `user`, `mail`, and—if needed—`permission` modules, plus the shared `Public` decorator, relevant config, and migration files.
2. Install the required NestJS, TypeORM, PostgreSQL, Passport/JWT, mail, throttling, and validation dependencies from `package.json`.
3. Configure `ConfigModule` and PostgreSQL `TypeOrmModule` in the host application; ensure all required entities are registered.
4. Import the modules, configure the global `JwtAuthGuard` and relevant `ThrottlerModule` configuration, and enable global request validation in the host application's bootstrap.
5. Set environment variables and apply appropriate migrations to a new database.
6. Configure the frontend verification and reset-password pages, email delivery, CORS, and API documentation.
7. Run the automated tests against an isolated database, and perform an integration smoke test in the host application.

**Important:** Copying only `AuthModule` is not enough yet. Package boundaries, configurable provider interfaces, and a separate-project integration smoke test are still recommended before advertising this as drop-in reusable.

## Security and deployment notes

- Access JWTs are linked to persisted user sessions, enabling immediate revocation.
- Refresh-token reuse detection currently tracks the **immediately preceding** token hash, not unlimited token history.
- Login is rate-limited and account lockout is implemented, but distributed deployments may need a shared throttling store.
- The application uses database migrations instead of auto-sync (`synchronize: false`).
- Do not expose `.env`, raw JWTs, refresh tokens, or SMTP credentials.
- Apply HTTPS, secure secret management, appropriate infrastructure controls, backups, and frontend token-handling practices before production deployment.
