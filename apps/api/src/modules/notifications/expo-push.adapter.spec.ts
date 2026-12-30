import { ExpoPushAdapter } from './expo-push.adapter';
import type { PushMessage } from './push-adapter.interface';

describe('ExpoPushAdapter', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  const makeMessage = (token: string, idx: number): PushMessage => ({
    token,
    platform: 'expo',
    title: `Order #${idx}`,
    body: 'Status updated',
    data: { orderId: `ord-${idx}` },
  });

  it('ignores non-Expo tokens and chunks deliveries to at most 100 messages', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = fetchMock as unknown as typeof fetch;

    const adapter = new ExpoPushAdapter({ accessToken: 'expo-secret' });
    const messages = [
      makeMessage('fcm-raw-token-skip', 0),
      ...Array.from({ length: 120 }, (_, i) => makeMessage(`ExponentPushToken[tok-${i}]`, i + 1)),
    ];

    await adapter.send(messages);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBatch = JSON.parse(
      String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body),
    );
    const secondBatch = JSON.parse(
      String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body),
    );
    expect(firstBatch).toHaveLength(100);
    expect(secondBatch).toHaveLength(20);
    expect(
      ((fetchMock.mock.calls[0] as [string, RequestInit])[1].headers as Record<string, string>)
        .Authorization,
    ).toBe('Bearer expo-secret');
  });

  it('returns without calling fetch when no Expo tokens are present', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const adapter = new ExpoPushAdapter();
    await adapter.send([makeMessage('web-endpoint-123456', 1)]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
