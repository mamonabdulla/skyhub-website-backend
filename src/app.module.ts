import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { ConfigModule, ConfigService } from '@nestjs/config';

import { TypeOrmModule } from '@nestjs/typeorm';

import { ThrottlerModule } from '@nestjs/throttler';

import { AuthModule } from './modules/auth/auth.module';

import { UserModule } from './modules/user/user.module';

import { PermissionModule } from './modules/permission/permission.module';

import { StudentModule } from './modules/student/student.module';

import { AdmissionModule } from './modules/admission/admission.module';

import { CourseModule } from './modules/course/course.module';

import { AttendanceModule } from './modules/attendance/attendance.module';

import { AcademicModule } from './modules/academic/academic.module';

import { JwtAuthGuard } from './modules/auth/guards/jwt-auth/jwt-auth.guard';

import { RolesGuard } from './common/guards/roles.guard';

import { PermissionsGuard } from './common/guards/permissions.guard';

import { validateEnvironment } from './config/env.validation';

import { FinanceModule } from './modules/finance/finance.module';

import { DashboardModule } from './modules/dashboard/dashboard.module';

import { StudentLifecycleModule } from './modules/student-lifecycle/student-lifecycle.module';

import { StudentProfileModule } from './modules/student-profile/student-profile.module';

import { StudentImportModule } from './modules/student-import/student-import.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnvironment,
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],

      useFactory: (configService: ConfigService) => {
        return {
          type: 'postgres',

          host: configService.get<string>(
            'DATABASE_HOST',
          ),

          port: Number(
            configService.get('DATABASE_PORT'),
          ),

          username: configService.get<string>(
            'DATABASE_USER',
          ),

          password: configService.get<string>(
            'DATABASE_PASSWORD',
          ),

          database: configService.get<string>(
            'DATABASE_NAME',
          ),

          // CONFIGURABLE DATABASE SSL
          ssl:
            configService.get<string>('DATABASE_SSL') === 'true'
              ? {
                  rejectUnauthorized: true,
                }
              : false,

          autoLoadEntities: true,

          synchronize: false,
        };
      },
    }),

    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 5,
      },
    ]),

    AuthModule,

    UserModule,

    PermissionModule,

    StudentModule,

    AdmissionModule,

    CourseModule,

    AttendanceModule,

    AcademicModule,

    FinanceModule,

    DashboardModule,

    StudentLifecycleModule,

    StudentProfileModule,

    StudentImportModule,
  ],

  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },

    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },

    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
  ],
})
export class AppModule {}