import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailerService } from '@nestjs-modules/mailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(
    private readonly mailerService: MailerService,
    private readonly configService: ConfigService,
  ) {}

  private getFrontendLink(path: string, token: string): string {
    const baseUrl =
      this.configService.get<string>('AUTH_FRONTEND_URL') ||
      'http://localhost:3001';

    const url = new URL(
      path,
      `${baseUrl.replace(/\/$/, '')}/`,
    );

    url.searchParams.set('token', token);

    return url.toString();
  }

  // ========================================
  // COMMON EMAIL DELIVERY
  // ========================================

  private async sendEmail(
    email: string,
    subject: string,
    html: string,
  ): Promise<void> {
    const provider = (
      this.configService.get<string>('MAIL_PROVIDER') ||
      'smtp'
    )
      .trim()
      .toLowerCase();

    // RESEND EMAIL API
    if (provider === 'resend') {
      const apiKey =
        this.configService.get<string>('RESEND_API_KEY');

      const from =
        this.configService.get<string>('RESEND_FROM');

      if (!apiKey || !from) {
        throw new Error(
          'Resend email configuration is missing',
        );
      }

      const response = await fetch(
        'https://api.resend.com/emails',
        {
          method: 'POST',

          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },

          body: JSON.stringify({
            from,
            to: [email],
            subject,
            html,
          }),

          signal: AbortSignal.timeout(15000),
        },
      );

      if (!response.ok) {
        this.logger.error(
          `Resend email delivery failed. Status: ${response.status}`,
        );

        throw new Error(
          'Email delivery failed through Resend',
        );
      }

      this.logger.log(
        'Email accepted by Resend successfully',
      );

      return;
    }

    // SMTP EMAIL DELIVERY
    if (provider === 'smtp') {
      await this.mailerService.sendMail({
        to: email,
        subject,
        html,
      });

      this.logger.log(
        'Email accepted by SMTP successfully',
      );

      return;
    }

    throw new Error(
      'Unsupported MAIL_PROVIDER configuration',
    );
  }

  // ========================================
  // EMAIL VERIFICATION
  // ========================================

  async sendVerificationEmail(
    email: string,
    token: string,
  ) {
    const verificationUrl = this.getFrontendLink(
      '/verify-email',
      token,
    );

    await this.sendEmail(
      email,
      'Verify your email',
      `
        <h2>Email Verification</h2>
        <p>Click the link below to verify your email:</p>

        <a href="${verificationUrl.replace(/&/g, '&amp;')}">
          Verify Email
        </a>
      `,
    );
  }

  // ========================================
  // FORGOT PASSWORD - RESET EMAIL
  // ========================================

  async sendPasswordResetEmail(
    email: string,
    token: string,
  ) {
    const resetUrl = this.getFrontendLink(
      '/reset-password',
      token,
    );

    await this.sendEmail(
      email,
      'Reset Your Password',
      `
        <h2>Password Reset Request</h2>

        <p>We received a request to reset your password.</p>

        <p>Click below to choose a new password:</p>

        <a href="${resetUrl.replace(/&/g, '&amp;')}">
          Reset Password
        </a>

        <p>Or use this reset token:</p>
        <p><strong>${token}</strong></p>

        <p>This token will expire in 15 minutes.</p>

        <p>
          If you did not request this password reset,
          you can ignore this email.
        </p>
      `,
    );
  }
}