import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const configService = app.get(ConfigService);

  const isProduction =
    configService.get<string>('NODE_ENV') === 'production';

  // COOKIE PARSER
  app.use(cookieParser());

  // GLOBAL DTO VALIDATION
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // CORS: ONLY ALLOW CONFIGURED FRONTEND ORIGINS
  const allowedOrigins = (
    configService.get<string>('CORS_ORIGINS') ?? ''
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (allowedOrigins.length > 0) {
    app.enableCors({
      origin: allowedOrigins,
      methods: [
        'GET',
        'POST',
        'PUT',
        'PATCH',
        'DELETE',
        'OPTIONS',
      ],
      credentials: true,
    });
  }

  // SWAGGER DOCUMENTATION
  // Disabled in production unless explicitly enabled.
  const enableSwagger =
    !isProduction ||
    configService.get<string>('ENABLE_SWAGGER') === 'true';

  if (enableSwagger) {
    const config = new DocumentBuilder()
      .setTitle('Reusable Authentication API')
      .setDescription(
        'Authentication, JWT, refresh tokens, user sessions, and permission management API.',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(
      app,
      config,
    );

    SwaggerModule.setup(
      'api',
      app,
      document,
    );
  }

  // CONFIGURABLE SERVER PORT
  const port = Number(
    configService.get<string>('PORT') ?? '3000',
  );

  // LISTEN ON ALL NETWORK INTERFACES
  // Compatible with localhost and cloud deployment.
  await app.listen(port, '0.0.0.0');
}

bootstrap();