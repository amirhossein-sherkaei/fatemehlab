import 'server-only';
import { getTrustedTorobPayPaymentUrl } from "@/lib/torobpay-url";

type TorobPayEnvelope<T> = {
  successful?: boolean;
  response?: T;
  error?: {
    code?: string;
    message?: string;
    user_message?: string;
  };
} & T;

export class TorobPayError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = 'TorobPayError';
  }
}

type TokenResponse = {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
};

type EligibilityResponse = {
  eligible?: boolean;
  title_message?: string;
  description?: string;
};

type PaymentTokenResponse = {
  paymentToken?: string;
  paymentPageUrl?: string;
};

type VerifyResponse = {
  transactionId?: string;
};

type PaymentStatusResponse = {
  status?: 'PENDING' | 'VERIFY' | 'SETTLE' | 'REVERT' | string;
  amount?: number | string;
  transactionId?: string;
};

export type TorobPayCartItem = {
  id: string;
  name: string;
  count: number;
  amount: number;
  category: string;
  commissionType?: number;
};
type CartItem = TorobPayCartItem;

type Cart = {
  cartId: string;
  totalAmount: number;
  taxAmount: number;
  shippingAmount: number;
  isTaxIncluded: boolean;
  isShipmentIncluded: boolean;
  cartItems: CartItem[];
};

type CreatePaymentInput = {
  amount: number;
  returnURL: string;
  transactionId: string;
  cartList: [Cart];
  address: string;
  postalCode: string;
  customer_full_name: string;
  city: string;
  province: string;
  registration_phone_number: string;
  mobile?: string;
  discountAmount?: number;
  externalSourceAmount?: number;
};

const TOKEN_MARGIN_MS = 60_000;
const REQUEST_TIMEOUT_MS = 15_000;

let cachedToken: string | null = null;
let tokenExpiresAt = 0;
let tokenPromise: Promise<string> | null = null;

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new TorobPayError(`Missing server configuration: ${name}`);
  }
  return value;
}

function baseUrl(): string {
  const value = requiredEnv('TOROBPAY_BASE_URL').replace(/\/+$/, '');

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new TorobPayError('Invalid TorobPay base URL');
  }

  // Credentials are sent to this origin. Never allow an arbitrary HTTPS host.
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname.toLowerCase() !== 'cpg.torobpay.com' ||
    parsed.port ||
    parsed.username ||
    parsed.password ||
    (parsed.pathname !== '/' && parsed.pathname !== '') ||
    parsed.search ||
    parsed.hash
  ) {
    throw new TorobPayError('TOROBPAY_BASE_URL must be https://cpg.torobpay.com');
  }

  return 'https://cpg.torobpay.com';
}

export function isTorobPayCredentialsConfigured(): boolean {
  return Boolean(
    process.env.TOROBPAY_CLIENT_ID?.trim() &&
    process.env.TOROBPAY_CLIENT_SECRET?.trim() &&
    process.env.TOROBPAY_USERNAME?.trim() &&
    process.env.TOROBPAY_PASSWORD?.trim() &&
    process.env.TOROBPAY_BASE_URL?.trim(),
  );
}

export function isTorobPayAmountSupported(amount: number): boolean {
  return Number.isSafeInteger(amount) && amount >= 200_000 && amount <= 1_000_000_000;
}

function unwrap<T>(payload: TorobPayEnvelope<T>): T {
  if (payload.successful === false) {
    throw new TorobPayError(
      payload.error?.user_message ||
        payload.error?.message ||
        'TorobPay request failed',
      payload.error?.code,
    );
  }

  if (payload.response && typeof payload.response === 'object') {
    return payload.response;
  }

  return payload as T;
}

async function request<T>(
  path: string,
  options: {
    method: 'GET' | 'POST';
    token?: string;
    body?: unknown;
    basicAuth?: string;
  },
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  if (options.basicAuth) {
    headers.Authorization = `Basic ${options.basicAuth}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    REQUEST_TIMEOUT_MS,
  );

  try {
    let response: Response;

    try {
      response = await fetch(`${baseUrl()}${path}`, {
        method: options.method,
        headers,
        body:
          options.body === undefined
            ? undefined
            : JSON.stringify(options.body),
        cache: 'no-store',
        signal: controller.signal,
      });
    } catch (error) {
      throw new TorobPayError(
        error instanceof Error && error.name === 'AbortError'
          ? 'TorobPay request timed out'
          : 'Could not connect to TorobPay',
        undefined,
        true,
      );
    }

    let payload: TorobPayEnvelope<T>;

    try {
      payload = (await response.json()) as TorobPayEnvelope<T>;
    } catch {
      throw new TorobPayError(
        `TorobPay returned an invalid response (${response.status})`,
        String(response.status),
        response.status >= 500 || response.status === 429 || response.ok,
      );
    }

    if (!response.ok) {
      const error = payload.error;
      throw new TorobPayError(
        error?.user_message ||
          error?.message ||
          `TorobPay HTTP error (${response.status})`,
        error?.code || String(response.status),
        response.status >= 500 || response.status === 429,
      );
    }

    return unwrap<T>(payload);
  } finally {
    clearTimeout(timeout);
  }
}

export async function getTorobPayAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < tokenExpiresAt - TOKEN_MARGIN_MS) {
    return cachedToken;
  }

  if (tokenPromise) return tokenPromise;

  tokenPromise = (async () => {
    const clientId = requiredEnv('TOROBPAY_CLIENT_ID');
    const clientSecret = requiredEnv('TOROBPAY_CLIENT_SECRET');
    const username = requiredEnv('TOROBPAY_USERNAME');
    const password = requiredEnv('TOROBPAY_PASSWORD');

    const basicAuth = Buffer.from(
      `${clientId}:${clientSecret}`,
      'utf8',
    ).toString('base64');

    const result = await request<TokenResponse>(
      '/api/online/v1/oauth/token',
      {
        method: 'POST',
        basicAuth,
        body: { username, password },
      },
    );

    const accessToken = result.access_token;

    if (!accessToken || typeof accessToken !== 'string') {
      throw new TorobPayError('TorobPay did not return an access token');
    }

    const expiresIn =
      Number.isFinite(result.expires_in) && (result.expires_in || 0) > 0
        ? result.expires_in!
        : 3600;

    cachedToken = accessToken;
    tokenExpiresAt = Date.now() + expiresIn * 1000;

    return accessToken;
  })();

  try {
    return await tokenPromise;
  } finally {
    tokenPromise = null;
  }
}

export async function checkTorobPayEligibility(amount: number) {
  if (!isTorobPayAmountSupported(amount)) {
    throw new TorobPayError('TorobPay amount must be between 200,000 and 1,000,000,000 IRR');
  }

  const token = await getTorobPayAccessToken();
  const query = new URLSearchParams({ amount: String(amount) });

  return request<EligibilityResponse>(
    `/api/online/offer/v1/eligible?${query.toString()}`,
    { method: 'GET', token },
  );
}

export async function createTorobPayPayment(
  input: CreatePaymentInput,
): Promise<{
  paymentToken: string;
  paymentPageUrl: string;
}> {
  if (!isTorobPayAmountSupported(input.amount)) {
    throw new TorobPayError('TorobPay amount must be between 200,000 and 1,000,000,000 IRR');
  }

  if (!input.transactionId || !input.returnURL) {
    throw new TorobPayError('Missing TorobPay transaction information');
  }

  const token = await getTorobPayAccessToken();

  const result = await request<PaymentTokenResponse>(
    '/api/online/payment/v1/token',
    {
      method: 'POST',
      token,
      body: {
        ...input,
        paymentMethodTypeDto: 'ONLINE_CREDIT',
      },
    },
  );

  if (
    typeof result.paymentToken !== 'string' ||
    !result.paymentToken ||
    typeof result.paymentPageUrl !== 'string'
  ) {
    throw new TorobPayError('Invalid TorobPay payment response', 'TOROBPAY_INVALID_PAYMENT_RESPONSE', true);
  }

  let trustedPaymentPageUrl: string;
  try {
    trustedPaymentPageUrl = getTrustedTorobPayPaymentUrl(result.paymentPageUrl);
  } catch {
    // Log only the hostname; never emit a full payment URL or payment token.
    const rejectedHost = (() => {
      try { return new URL(result.paymentPageUrl).hostname.toLowerCase(); }
      catch { return "invalid-url"; }
    })();
    console.error("[TorobPay Redirect Host Rejected]", { hostname: rejectedHost });
    throw new TorobPayError("Untrusted TorobPay payment URL", "TOROBPAY_UNTRUSTED_PAYMENT_URL", true);
  }

  return {
    paymentToken: result.paymentToken,
    paymentPageUrl: trustedPaymentPageUrl,
  };
}

export async function verifyTorobPayPayment(paymentToken: string) {
  if (!paymentToken) {
    throw new TorobPayError('Missing TorobPay payment token');
  }

  const token = await getTorobPayAccessToken();

  return request<VerifyResponse>(
    '/api/online/payment/v1/verify',
    {
      method: 'POST',
      token,
      body: { paymentToken },
    },
  );
}

export async function settleTorobPayPayment(paymentToken: string) {
  if (!paymentToken) {
    throw new TorobPayError('Missing TorobPay payment token');
  }

  const token = await getTorobPayAccessToken();

  return request<Record<string, unknown>>(
    '/api/online/payment/v1/settle',
    {
      method: 'POST',
      token,
      body: { paymentToken },
    },
  );
}


export async function getTorobPayPaymentStatus(paymentToken: string): Promise<PaymentStatusResponse> {
  if (!paymentToken) {
    throw new TorobPayError('Missing TorobPay payment token');
  }

  const token = await getTorobPayAccessToken();
  const query = new URLSearchParams({ paymentToken });
  return request<PaymentStatusResponse>(
    `/api/online/payment/v1/status?${query.toString()}`,
    { method: 'GET', token },
  );
}
