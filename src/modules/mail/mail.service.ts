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

  // ========================================
  // GENERATE FRONTEND AUTH LINK
  // ========================================

  private getFrontendLink(
    path: string,
    token: string,
    useFragment = false,
  ): string {
    const baseUrl =
      this.configService.get<string>('AUTH_FRONTEND_URL') ||
      'http://localhost:3001';

    const url = new URL(
      path,
      `${baseUrl.replace(/\/$/, '')}/`,
    );

    if (useFragment) {
      // Keep reset tokens out of HTTP request URLs.
      url.hash = new URLSearchParams({
        token,
      }).toString();
    } else {
      // Preserve existing email verification behavior.
      url.searchParams.set('token', token);
    }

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
    // Use a URL fragment instead of a query parameter.
    const resetUrl = this.getFrontendLink(
      '/admin/reset-password',
      token,
      true,
    );

    const safeResetUrl = resetUrl
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    await this.sendEmail(
      email,
      'Reset Your Password | SkyHub Aviation Academy',
      `
        <div style="
          margin: 0;
          padding: 32px 16px;
          background-color: #f3f7fc;
          font-family: Arial, sans-serif;
        ">

          <div style="
            max-width: 560px;
            margin: 0 auto;
            background-color: #ffffff;
            border-radius: 16px;
            overflow: hidden;
            border: 1px solid #e2e8f0;
          ">

            <div style="
              padding: 30px 24px;
              background-color: #0b3977;
              text-align: center;
              color: #ffffff;
            ">
              <h2 style="
                margin: 0;
                font-size: 23px;
              ">
                SkyHub Aviation Academy
              </h2>

              <p style="
                margin: 10px 0 0;
                color: #c7d9f0;
                font-size: 13px;
                letter-spacing: 1px;
              ">
                ADMIN PORTAL SECURITY
              </p>
            </div>

            <div style="
              padding: 32px 28px;
              color: #243a55;
              font-size: 14px;
              line-height: 1.8;
            ">

              <h2 style="
                margin-top: 0;
                color: #112745;
                font-size: 24px;
              ">
                Reset Your Password
              </h2>

              <p>Hello,</p>

              <p>
                We received a request to reset the password
                for your SkyHub Academy Admin Portal account.
              </p>

              <p>
                Click the button below to create a new,
                secure password.
              </p>

              <div style="
                text-align: center;
                margin: 30px 0;
              ">
                <a
                  href="${safeResetUrl}"
                  style="
                    display: inline-block;
                    padding: 14px 30px;
                    background-color: #155fc9;
                    color: #ffffff;
                    font-size: 14px;
                    font-weight: bold;
                    text-decoration: none;
                    border-radius: 8px;
                  "
                >
                  Reset Password
                </a>
              </div>

              <div style="
                padding: 14px 16px;
                background-color: #fff5e5;
                border-radius: 8px;
                color: #925a12;
                font-size: 13px;
              ">
                <strong>Security Notice:</strong>
                This password reset link expires in
                15 minutes and can only be used once.
              </div>

              <p style="margin-top: 24px;">
                If you did not request a password reset,
                you can safely ignore this email.
                Your current password will remain unchanged.
              </p>

              <p>
                Regards,<br />
                <strong>SkyHub Aviation Academy</strong><br />
                Administration Team
              </p>

            </div>

            <div style="
              padding: 20px;
              border-top: 1px solid #e2e8f0;
              background-color: #f8fafc;
              text-align: center;
              color: #64748b;
              font-size: 11px;
            ">
              This is an automated security email.
              Please do not reply.
              <br /><br />
              &copy; SkyHub Aviation Academy.
              All rights reserved.
            </div>

          </div>

        </div>
      `,
    );
  }
}