import type {
  ConfigurationOptions,
  EmailOptions,
  SendResult,
  SMTPConfiguration
} from './interfaces/index.js';

import { Configuration } from './Configuration.js';
import { SMTPClient } from './SMTPClient.js';
import { verifyEmailDomain } from './utils/index.js';

/**
 * @description Lightweight replacement for Nodemailer, supporting HTML, international symbols, and more.
 * @example
 * const config = {
 *   user: 'me@mydomain.com',
 *   password: 'YOUR_PASSWORD_HERE',
 *   host: 'smtp.email-provider.com'
 * };
 *
 * const emailOptions = {
 *   from: 'me@mydomain.com',
 *   subject: 'Test Email',
 *   text: 'Hello!',
 *   to: 'you@yourdomain.com'
 * };
 *
 * await new MikroMail({ config }).send(emailOptions);
 */
export class MikroMail {
  private readonly smtpClient: SMTPClient;
  private readonly config: SMTPConfiguration;

  constructor(options?: ConfigurationOptions) {
    const config = new Configuration(options).get();

    const smtpClient = new SMTPClient(config);

    this.smtpClient = smtpClient;
    this.config = config;
  }

  /**
   * Sends an email to valid domains.
   * @returns The result of the send operation.
   */
  public async send(emailOptions: EmailOptions): Promise<SendResult> {
    try {
      const recipients = Array.isArray(emailOptions.to)
        ? emailOptions.to
        : [emailOptions.to];

      // Only check MX records if not explicitly skipped (for test providers)
      if (!this.config.skipMXRecordCheck) {
        for (const recipient of recipients) {
          const hasMXRecords = await verifyEmailDomain(recipient);
          if (!hasMXRecords)
            console.warn(
              `Warning: No MX records found for recipient domain: ${recipient}`
            );
        }
      }

      return await this.smtpClient.sendEmail(emailOptions);
    } catch (error) {
      return {
        success: false,
        error: `Error in email sending process: ${(error as Error).message}`
      };
    } finally {
      await this.smtpClient.close();
    }
  }
}
