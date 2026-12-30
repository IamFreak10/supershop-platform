import type { PushAdapter, PushMessage } from './push-adapter.interface';

const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';
const EXPO_BATCH_SIZE = 100;
const EXPO_TOKEN_PATTERN = /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/;

export interface ExpoPushConfig {
  accessToken?: string;
  endpoint?: string;
  timeoutMs?: number;
}

/**
 * Sends push notifications to Expo Push Service in bounded batches.
 * Never logs device tokens or customer PII.
 */
export class ExpoPushAdapter implements PushAdapter {
  readonly providerName = 'expo';
  private readonly endpoint: string;
  private readonly timeoutMs: number;

  constructor(private readonly config: ExpoPushConfig = {}) {
    this.endpoint = config.endpoint ?? EXPO_PUSH_ENDPOINT;
    this.timeoutMs = config.timeoutMs ?? 8000;
  }

  async send(messages: PushMessage[]): Promise<void> {
    const expoMessages = messages
      .filter((message) => EXPO_TOKEN_PATTERN.test(message.token))
      .map((message) => ({
        to: message.token,
        title: message.title,
        body: message.body,
        data: message.data,
        sound: 'default' as const,
      }));

    if (expoMessages.length === 0) {
      return;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (this.config.accessToken) {
      headers.Authorization = `Bearer ${this.config.accessToken}`;
    }

    for (let i = 0; i < expoMessages.length; i += EXPO_BATCH_SIZE) {
      const batch = expoMessages.slice(i, i + EXPO_BATCH_SIZE);
      const response = await fetch(this.endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(batch),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        throw new Error(`Expo push delivery failed with status ${response.status}.`);
      }
    }
  }
}
