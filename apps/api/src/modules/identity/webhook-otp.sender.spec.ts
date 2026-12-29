import { WebhookOtpSender } from './webhook-otp.sender';

describe('WebhookOtpSender', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('posts expected payload with bearer token when configured', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = fetchMock as unknown as typeof fetch;

    const sender = new WebhookOtpSender({
      webhookUrl: 'https://sms.example.test/send',
      token: 'secret-token',
      sender: 'GreenBasket',
    });
    await sender.sendOtp('+8801712345678', '123456');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://sms.example.test/send');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer secret-token');
    const body = JSON.parse(String(init.body));
    expect(body.phone).toBe('+8801712345678');
    expect(body.code).toBe('123456');
    expect(body.sender).toBe('GreenBasket');
  });

  it('throws a sanitized error without leaking phone or OTP code on failure', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 502 }) as unknown as typeof fetch;
    const sender = new WebhookOtpSender({ webhookUrl: 'https://sms.example.test/send' });

    await expect(sender.sendOtp('+8801712345678', '654321')).rejects.toThrow('status 502');
    await expect(sender.sendOtp('+8801712345678', '654321')).rejects.not.toThrow('654321');
    await expect(sender.sendOtp('+8801712345678', '654321')).rejects.not.toThrow('8801712345678');
  });
});
