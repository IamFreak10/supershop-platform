export type SslcommerzInitPayload = Record<string, string>;

export interface SslcommerzSession {
  GatewayPageURL: string;
  sessionkey?: string;
}

export interface SslcommerzValidation {
  status?: string;
  tran_id?: string;
  val_id?: string;
  amount?: string;
  currency?: string;
  currency_type?: string;
  risk_level?: string | number;
}

const SANDBOX_BASE_URL = 'https://sandbox.sslcommerz.com';

export class SslcommerzGateway {
  constructor(
    private readonly storeId: string,
    private readonly storePassword: string,
    private readonly request: typeof fetch = fetch,
  ) {}

  async createSession(payload: SslcommerzInitPayload): Promise<SslcommerzSession> {
    const form = new URLSearchParams({
      store_id: this.storeId,
      store_passwd: this.storePassword,
      ...payload,
    });
    const response = await this.request(`${SANDBOX_BASE_URL}/gwprocess/v4/api.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`SSLCommerz session request failed (${response.status}).`);

    const body: unknown = await response.json();
    if (!body || typeof body !== 'object') throw new Error('Invalid SSLCommerz session response.');
    const session = body as Partial<SslcommerzSession> & { status?: unknown };
    if (session.status !== 'SUCCESS' || typeof session.GatewayPageURL !== 'string') {
      throw new Error('SSLCommerz did not return a payment session.');
    }

    const gatewayUrl = new URL(session.GatewayPageURL);
    if (gatewayUrl.protocol !== 'https:' || gatewayUrl.hostname !== 'sandbox.sslcommerz.com') {
      throw new Error('SSLCommerz returned a non-sandbox payment URL.');
    }
    return {
      GatewayPageURL: gatewayUrl.toString(),
      sessionkey: typeof session.sessionkey === 'string' ? session.sessionkey : undefined,
    };
  }

  async validateTransaction(validationId: string): Promise<SslcommerzValidation> {
    const url = new URL('/validator/api/validationserverAPI.php', SANDBOX_BASE_URL);
    url.search = new URLSearchParams({
      val_id: validationId,
      store_id: this.storeId,
      store_passwd: this.storePassword,
      v: '1',
      format: 'json',
    }).toString();
    const response = await this.request(url, {
      method: 'GET',
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`SSLCommerz validation failed (${response.status}).`);

    const body: unknown = await response.json();
    if (!body || typeof body !== 'object') {
      throw new Error('Invalid SSLCommerz validation response.');
    }
    return body as SslcommerzValidation;
  }
}
