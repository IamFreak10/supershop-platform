import { SslcommerzGateway } from './sslcommerz.gateway';

describe('SslcommerzGateway', () => {
  it('creates sessions only from the fixed sandbox endpoint', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const request: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), init });
      return new Response(
        JSON.stringify({
          status: 'SUCCESS',
          GatewayPageURL: 'https://sandbox.sslcommerz.com/gwprocess/v4/gw.php?Q=1',
          sessionkey: 'sandbox-session',
        }),
        { status: 200 },
      );
    };
    const gateway = new SslcommerzGateway('sandbox-store', 'sandbox-password', request);
    const session = await gateway.createSession({ tran_id: 'SSabc123' });

    expect(calls[0]?.url).toBe('https://sandbox.sslcommerz.com/gwprocess/v4/api.php');
    expect(calls[0]?.init?.method).toBe('POST');
    expect(String(calls[0]?.init?.body)).toContain('store_id=sandbox-store');
    expect(session.sessionkey).toBe('sandbox-session');
  });

  it('rejects a live gateway URL returned by a response', async () => {
    const request: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          status: 'SUCCESS',
          GatewayPageURL: 'https://securepay.sslcommerz.com/gwprocess/v4/gw.php',
        }),
        { status: 200 },
      );
    const gateway = new SslcommerzGateway('sandbox-store', 'sandbox-password', request);

    await expect(gateway.createSession({ tran_id: 'SSabc123' })).rejects.toThrow(
      'non-sandbox payment URL',
    );
  });

  it('validates transactions through the fixed sandbox validation endpoint', async () => {
    let requestedUrl = '';
    const request: typeof fetch = async (input) => {
      requestedUrl = String(input);
      return new Response(JSON.stringify({ status: 'VALID', tran_id: 'SSabc123' }), {
        status: 200,
      });
    };
    const gateway = new SslcommerzGateway('sandbox-store', 'sandbox-password', request);
    await gateway.validateTransaction('VAL-123');

    const url = new URL(requestedUrl);
    expect(url.origin).toBe('https://sandbox.sslcommerz.com');
    expect(url.pathname).toBe('/validator/api/validationserverAPI.php');
    expect(url.searchParams.get('store_passwd')).toBe('sandbox-password');
    expect(url.searchParams.get('val_id')).toBe('VAL-123');
  });
});
