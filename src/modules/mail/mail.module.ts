import { Module } from '@nestjs/common';
import { MailerModule } from '@nestjs-modules/mailer';
import { ConfigService } from '@nestjs/config';

import { MailService } from './mail.service';

@Module({
  imports: [
    MailerModule.forRootAsync({
      inject: [ConfigService],

      useFactory: (configService: ConfigService) => {
        const provider = (
          configService.get<string>('MAIL_PROVIDER') ||
          'smtp'
        )
          .trim()
          .toLowerCase();

        // RESEND PROVIDER
        // SMTP connection is not required.
        if (provider === 'resend') {
          return {
            transport: {
              jsonTransport: true,
            },

            defaults: {
              from: configService.get<string>('RESEND_FROM'),
            },
          };
        }

        // SMTP PROVIDER
        const port = Number(
          configService.get<string>('MAIL_PORT'),
        );

        return {
          transport: {
            host: configService.get<string>('MAIL_HOST'),

            port,

            secure: port === 465,

            auth: {
              user: configService.get<string>('MAIL_USER'),

              pass: configService.get<string>('MAIL_PASSWORD'),
            },
          },

          defaults: {
            from: configService.get<string>('MAIL_FROM'),
          },
        };
      },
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