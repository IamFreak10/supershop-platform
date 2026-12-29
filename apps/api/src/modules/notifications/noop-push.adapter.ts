import { Injectable } from '@nestjs/common';
import type { PushAdapter, PushMessage } from './push-adapter.interface';

/**
 * Local/test push adapter that accepts deliveries without calling external networks
 * or logging device tokens/customer payload details. Replace with FCM/APNs/Expo Push
 * via DI binding on PUSH_ADAPTER in production deployments.
 */
@Injectable()
export class NoopPushAdapter implements PushAdapter {
  readonly providerName = 'noop';

  async send(_messages: PushMessage[]): Promise<void> {
    // Intentionally a no-op in local/test mode.
  }
}
