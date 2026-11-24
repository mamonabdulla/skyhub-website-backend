import { Module } from '@nestjs/common';
import { MailerModule } from '@nestjs-modules/mailer';
import { ConfigService } from '@nestjs/config';

import { MailService } from './mail.service';

@Module({
  imports: [
    MailerModule.forRootAsync({
      inject: [ConfigService],

      useFactory: (configService: ConfigService) => ({
        transport: {
          host: configService.get<string>('MAIL_HOST'),

          port: Number(
            configService.get<string>('MAIL_PORT'),
          ),

          secure: false,

          auth: {
            user: configService.get<string>('MAIL_USER'),

            pass: configService.get<string>('MAIL_PASSWORD'),
          },
        },

        defaults: {
          from: configService.get<string>('MAIL_FROM'),
        },
      }),
    }),
  ],

  providers: [
    MailService,
  ],

  exports: [
    MailService,
  ],
})
export class MailModule {}