import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailerService } from '@nestjs-modules/mailer';

@Injectable()
export class MailService {
  constructor(
    private readonly mailerService: MailerService,
    private readonly configService: ConfigService,
  ) {}

  private getFrontendLink(path: string, token: string): string {
    const baseUrl =
      this.configService.get<string>('AUTH_FRONTEND_URL') ||
      'http://localhost:3001';

    const url = new URL(path, `${baseUrl.replace(/\/$/, '')}/`);
    url.searchParams.set('token', token);
    return url.toString();
  }

  // EMAIL VERIFICATION
  async sendVerificationEmail(email: string, token: string) {
    const verificationUrl = this.getFrontendLink('/verify-email', token);

    await this.mailerService.sendMail({
      to: email,
      subject: 'Verify your email',
      html: `
        <h2>Email Verification</h2>
        <p>Click the link below to verify your email:</p>
        <a href="${verificationUrl.replace(/&/g, '&amp;')}">
          Verify Email
        </a>
      `,
    });
  }

  // FORGOT PASSWORD - RESET EMAIL
  async sendPasswordResetEmail(email: string, token: string) {
    const resetUrl = this.getFrontendLink('/reset-password', token);

    await this.mailerService.sendMail({
      to: email,
      subject: 'Reset Your Password',
      html: `
        <h2>Password Reset Request</h2>
        <p>We received a request to reset your password.</p>
        <p>Click below to choose a new password:</p>
        <a href="${resetUrl.replace(/&/g, '&amp;')}">
          Reset Password
        </a>
        <p>Or use this reset token:</p>
        <p><strong>${token}</strong></p>
        <p>This token will expire in 15 minutes.</p>
        <p>If you did not request this password reset, you can ignore this email.</p>
      `,
    });
  }
}
