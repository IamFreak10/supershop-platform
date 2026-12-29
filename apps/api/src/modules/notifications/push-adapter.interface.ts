import type { PushPlatform } from '@supershop/contracts';

export interface PushMessage {
  token: string;
  platform: PushPlatform;
  title: string;
  body: string;
  data: Record<string, unknown>;
}

export interface PushAdapter {
  readonly providerName: string;
  send(messages: PushMessage[]): Promise<void>;
}

export const PUSH_ADAPTER = Symbol('PUSH_ADAPTER');
