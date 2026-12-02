export function validateEnvironment(config: Record<string, unknown>) {
  const required = [
    'DATABASE_HOST',
    'DATABASE_PORT',
    'DATABASE_USER',
    'DATABASE_PASSWORD',
    'DATABASE_NAME',
    'JWT_SECRET',
    'JWT_EXPIRES_IN',
    'STUDENT_IMPORT_SIGNING_SECRET',
  ];

  // ========================================
  // EMAIL PROVIDER CONFIGURATION
  // ========================================

  const mailProvider = String(
    config.MAIL_PROVIDER || 'smtp',
  )
    .trim()
    .toLowerCase();

  if (!['smtp', 'resend'].includes(mailProvider)) {
    throw new Error(
      'MAIL_PROVIDER must be smtp or resend',
    );
  }

  config.MAIL_PROVIDER = mailProvider;

  // SMTP REQUIRED VARIABLES
  if (mailProvider === 'smtp') {
    required.push(
      'MAIL_HOST',
      'MAIL_PORT',
      'MAIL_USER',
      'MAIL_PASSWORD',
      'MAIL_FROM',
    );
  }

  // RESEND REQUIRED VARIABLES
  if (mailProvider === 'resend') {
    required.push(
      'RESEND_API_KEY',
      'RESEND_FROM',
    );
  }

  // ========================================
  // REQUIRED ENVIRONMENT VARIABLES
  // ========================================

  for (const key of required) {
    if (
      typeof config[key] !== 'string' ||
      !config[key].trim()
    ) {
      throw new Error(
        `Missing or empty environment variable: ${key}`,
      );
    }
  }

  // ========================================
  // PORT VALIDATION
  // ========================================

  const portKeys = [
    'DATABASE_PORT',
    'PORT',
  ];

  if (mailProvider === 'smtp') {
    portKeys.push('MAIL_PORT');
  }

  for (const key of portKeys) {
    const value = config[key];

    if (value === undefined || value === '') {
      if (key === 'PORT') continue;

      throw new Error(
        `Missing environment variable: ${key}`,
      );
    }

    const port = Number(value);

    if (
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535
    ) {
      throw new Error(
        `Invalid port number in ${key}`,
      );
    }
  }

  // ========================================
  // DATABASE SSL CONFIGURATION
  // ========================================

  if (
    config.DATABASE_SSL === undefined ||
    config.DATABASE_SSL === ''
  ) {
    config.DATABASE_SSL = 'false';
  }

  if (
    !['true', 'false'].includes(
      String(config.DATABASE_SSL),
    )
  ) {
    throw new Error(
      'DATABASE_SSL must be true or false',
    );
  }

  // ========================================
  // JWT CONFIGURATION
  // ========================================

  if (
    !/^\d+[smhd]$/.test(
      String(config.JWT_EXPIRES_IN),
    )
  ) {
    throw new Error(
      'JWT_EXPIRES_IN must be a duration such as 15m or 1h',
    );
  }

  // ========================================
  // STUDENT IMPORT SECURITY CONFIGURATION
  // ========================================

  const studentImportSecret = String(
    config.STUDENT_IMPORT_SIGNING_SECRET,
  );

  if (
    Buffer.byteLength(
      studentImportSecret,
      'utf8',
    ) < 32
  ) {
    throw new Error(
      'STUDENT_IMPORT_SIGNING_SECRET must contain at least 32 bytes',
    );
  }

  if (
    /\s/.test(studentImportSecret)
  ) {
    throw new Error(
      'STUDENT_IMPORT_SIGNING_SECRET must not contain whitespace',
    );
  }

  if (
    studentImportSecret ===
    String(config.JWT_SECRET)
  ) {
    throw new Error(
      'STUDENT_IMPORT_SIGNING_SECRET must be different from JWT_SECRET',
    );
  }

  // ========================================
  // APPLICATION ENVIRONMENT
  // ========================================

  const environment = config.NODE_ENV;

  if (
    environment !== undefined &&
    !['development', 'test', 'production'].includes(
      String(environment),
    )
  ) {
    throw new Error(
      'NODE_ENV must be development, test, or production',
    );
  }

  // ========================================
  // PRODUCTION SECURITY
  // ========================================

  if (environment === 'production') {
    if (String(config.JWT_SECRET).length < 32) {
      throw new Error(
        'JWT_SECRET must contain at least 32 characters in production',
      );
    }

    if (
      !config.CORS_ORIGINS ||
      !String(config.CORS_ORIGINS).trim()
    ) {
      throw new Error(
        'CORS_ORIGINS is required in production',
      );
    }
  }

  return config;
}