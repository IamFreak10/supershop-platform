import type { OtpSender } from './otp.service';

export interface WebhookOtpConfig {
  webhookUrl: string;
  token?: string;
  sender?: string;
  timeoutMs?: number;
}

/**
 * Generic HTTP SMS gateway adapter compatible with any SMS bridge endpoint.
 * Never logs or exposes phone numbers or OTP codes in thrown errors.
 */
export class WebhookOtpSender implements OtpSender {
  readonly providerName = 'webhook';
  private readonly timeoutMs: number;

  constructor(private readonly config: WebhookOtpConfig) {
    this.timeoutMs = config.timeoutMs ?? 8000;
  }

  async sendOtp(phone: string, code: string): Promise<void> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.config.token) {
      headers.Authorization = `Bearer ${this.config.token}`;
    }

    const response = await fetch(this.config.webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        phone,
        code,
        sender: this.config.sender ?? 'SuperShop',
        message: `Your SuperShop verification code is ${code}. It expires in 5 minutes.`,
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      throw new Error(`SMS webhook delivery failed with status ${response.status}.`);
    }
  }
}
