import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";

export type DigipayEnvironment = "uat" | "live";

export type DigipayPurchaseType = 5 | 11 | 13 | 24;

export type DigipayBasketLineInput = {
  productCode: string;
  brandKey: string | null;
  categoryKey: string | null;
  count: number;
};

export type DigipayBasketItem = {
  productCode: string;
  brand: string;
  productType: 1 | 2 | 3 | 4;
  count: number;
};

export type DigipayDeliveryProductInput = {
  name: string | null;
  quantity: number;
  option1Name: string | null;
  option1Value: string | null;
  option2Name: string | null;
  option2Value: string | null;
};

type DigipayApiResult = {
  status?: number;
  message?: string;
  level?: string;
  title?: string;
};

type DigipayTokenResponse = {
  access_token?: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
};

type DigipayTicketResponse = {
  result?: DigipayApiResult;
  ticket?: string;
  redirectUrl?: string;
};

type DigipayVerifyResponse = {
  result?: DigipayApiResult;
  trackingCode?: string;
  providerId?: string;
  amount?: string | number;
  paymentGateway?: number;
  additionalInfo?: Record<string, unknown>;
};

type TokenCache = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
};

export class DigipayError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly httpStatus: number | null;

  constructor(
    message: string,
    options: { code?: string; retryable?: boolean; httpStatus?: number | null } = {},
  ) {
    super(message);
    this.name = "DigipayError";
    this.code = options.code ?? "DIGIPAY_ERROR";
    this.retryable = options.retryable ?? false;
    this.httpStatus = options.httpStatus ?? null;
  }
}

let tokenCache: TokenCache | null = null;
let tokenPromise: Promise<string> | null = null;

const UPG_VERSION = "2022-02-02";
const TOKEN_SKEW_MS = 60_000;
const REQUEST_TIMEOUT_MS = 15_000;

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new DigipayError(
      "تنظیمات اتصال دیجی‌پی کامل نیست. متغیر " + name + " در محیط سرور تنظیم نشده است.",
      { code: "DIGIPAY_CONFIG_MISSING" },
    );
  }
  return value;
}

function readEnvironment(): DigipayEnvironment {
  const value = (process.env.DIGIPAY_ENV || "uat").trim().toLowerCase();
  if (value !== "uat" && value !== "live") {
    throw new DigipayError("مقدار DIGIPAY_ENV باید uat یا live باشد.", {
      code: "DIGIPAY_CONFIG_INVALID",
    });
  }
  return value;
}

export function getDigipayBaseUrl(): string {
  return readEnvironment() === "live"
    ? "https://api.mydigipay.com/digipay/api"
    : "https://uat.mydigipay.info/digipay/api";
}

/** Customer checkout stays closed unless explicitly enabled per Vercel environment. */
export function isDigipayPaymentsEnabled(): boolean {
  return process.env.DIGIPAY_PAYMENTS_ENABLED?.trim().toLowerCase() === "true";
}

export function isDigipayCredentialsConfigured(): boolean {
  return Boolean(
    process.env.DIGIPAY_CLIENT_ID?.trim()
    && process.env.DIGIPAY_CLIENT_SECRET?.trim()
    && process.env.DIGIPAY_USERNAME?.trim()
    && process.env.DIGIPAY_PASSWORD?.trim(),
  );
}

export function isDigipayBasketConfigured(): boolean {
  try {
    // UPG documents `brand` as a string value (for example, "SampleBrand"),
    // not as a mandatory numeric brand ID. Actual product brands are passed
    // through from the catalog; optional maps only normalize merchant values.
    const defaultProductType = Number(process.env.DIGIPAY_DEFAULT_PRODUCT_TYPE || "2");
    if (!Number.isInteger(defaultProductType) || defaultProductType < 1 || defaultProductType > 4) {
      return false;
    }
    const productTypeMap = parseMap(
      process.env.DIGIPAY_PRODUCT_TYPE_MAP_JSON,
      "DIGIPAY_PRODUCT_TYPE_MAP_JSON",
    );
    if (Object.values(productTypeMap).some((value) => {
      const type = Number(value);
      return !Number.isInteger(type) || type < 1 || type > 4;
    })) return false;
    parseMap(process.env.DIGIPAY_BRAND_MAP_JSON, "DIGIPAY_BRAND_MAP_JSON");
    return true;
  } catch {
    return false;
  }
}

function parseMap(raw: string | undefined, variableName: string): Record<string, string> {
  if (!raw?.trim()) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Expected an object");
    }
    const entries = Object.entries(value as Record<string, unknown>);
    const map: Record<string, string> = {};
    for (const [key, item] of entries) {
      if (typeof item !== "string" || !item.trim()) {
        throw new Error("All map values must be non-empty strings");
      }
      map[key.trim().toLocaleLowerCase("en-US")] = item.trim();
    }
    return map;
  } catch {
    throw new DigipayError(
      "قالب متغیر " + variableName + " معتبر نیست؛ باید یک شیء JSON از کلید به شناسه باشد.",
      { code: "DIGIPAY_CONFIG_INVALID" },
    );
  }
}

export function buildDigipayBasketItems(
  lines: DigipayBasketLineInput[],
): DigipayBasketItem[] {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new DigipayError("سبد خرید دیجی‌پی خالی است.", { code: "DIGIPAY_BASKET_EMPTY" });
  }

  const brandMap = parseMap(process.env.DIGIPAY_BRAND_MAP_JSON, "DIGIPAY_BRAND_MAP_JSON");
  const productTypeMap = parseMap(
    process.env.DIGIPAY_PRODUCT_TYPE_MAP_JSON,
    "DIGIPAY_PRODUCT_TYPE_MAP_JSON",
  );
  const defaultBrand = process.env.DIGIPAY_DEFAULT_BRAND?.trim()
    || process.env.DIGIPAY_DEFAULT_BRAND_ID?.trim()
    || "";
  const defaultProductType = Number(process.env.DIGIPAY_DEFAULT_PRODUCT_TYPE || "2");

  if (!Number.isInteger(defaultProductType) || defaultProductType < 1 || defaultProductType > 4) {
    throw new DigipayError("DIGIPAY_DEFAULT_PRODUCT_TYPE باید یکی از اعداد 1 تا 4 باشد.", {
      code: "DIGIPAY_CONFIG_INVALID",
    });
  }

  return lines.map((line) => {
    const productCode = line.productCode?.trim() || "";
    const sourceBrand = line.brandKey?.trim() || "";
    const brandKey = sourceBrand.toLocaleLowerCase("en-US");
    const categoryKey = line.categoryKey?.trim().toLocaleLowerCase("en-US") || "";
    const brand = sourceBrand ? (brandMap[brandKey] || sourceBrand) : defaultBrand;
    const productTypeValue = categoryKey ? productTypeMap[categoryKey] : undefined;
    const productType = productTypeValue === undefined
      ? defaultProductType
      : Number(productTypeValue);

    if (!productCode || productCode.length > 100) {
      throw new DigipayError("کد/SKU یکی از کالاهای سبد خرید دیجی‌پی معتبر نیست.", {
        code: "DIGIPAY_BASKET_PRODUCT_CODE_INVALID",
      });
    }
    if (!Number.isSafeInteger(line.count) || line.count < 1) {
      throw new DigipayError("تعداد یکی از کالاهای سبد خرید دیجی‌پی معتبر نیست.", {
        code: "DIGIPAY_BASKET_COUNT_INVALID",
      });
    }
    if (!brand) {
      throw new DigipayError(
        brandKey
          ? "برای برند «" + line.brandKey + "» شناسه واقعی دیجی‌پی در نقشه برند ثبت نشده است."
          : "شناسه پیش‌فرض برند دیجی‌پی برای کالای بدون برند تنظیم نشده است.",
        { code: "DIGIPAY_BASKET_BRAND_MISSING" },
      );
    }
    if (!Number.isInteger(productType) || productType < 1 || productType > 4) {
      throw new DigipayError(
        categoryKey
          ? "نوع کالای دسته‌بندی «" + line.categoryKey + "» در نقشه نوع کالا معتبر نیست."
          : "نوع پیش‌فرض کالای دیجی‌پی معتبر نیست.",
        { code: "DIGIPAY_BASKET_PRODUCT_TYPE_INVALID" },
      );
    }

    return {
      productCode,
      brand,
      productType: productType as 1 | 2 | 3 | 4,
      count: line.count,
    };
  });
}

/** UPG Delivery expects the customer-facing Persian product name and model,
 * not internal database SKUs or quantity annotations. */
export function buildDigipayDeliveryProducts(lines: DigipayDeliveryProductInput[]): string[] {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new DigipayError("فهرست کالاهای تحویلی دیجی‌پی خالی است.", {
      code: "DIGIPAY_DELIVERY_PRODUCTS_MISSING",
    });
  }

  return lines.map((line) => {
    const name = line.name?.trim() || "";
    if (!name || !Number.isSafeInteger(line.quantity) || line.quantity < 1) {
      throw new DigipayError("نام یا تعداد یکی از کالاهای تحویلی معتبر نیست.", {
        code: "DIGIPAY_DELIVERY_PRODUCT_INVALID",
      });
    }
    const options = [
      line.option1Value?.trim()
        ? `${line.option1Name?.trim() || "مدل"}: ${line.option1Value.trim()}`
        : "",
      line.option2Value?.trim()
        ? `${line.option2Name?.trim() || "مدل دوم"}: ${line.option2Value.trim()}`
        : "",
    ].filter(Boolean);
    const model = options.length ? ` — ${options.join("، ")}` : "";
    return `${name}${model}`.slice(0, 240);
  });
}

/** UPG limits basketId to 30 characters. Hash the stable attempt UUID into a
 * deterministic, collision-resistant identifier without exposing internal IDs. */
export function buildDigipayBasketId(providerId: string): string {
  const normalized = providerId.trim();
  if (!normalized || normalized.length > 100) {
    throw new DigipayError("شناسه سبد خرید دیجی‌پی معتبر نیست.", {
      code: "DIGIPAY_BASKET_ID_INVALID",
    });
  }
  return "fbl" + createHash("sha256").update(normalized, "utf8").digest("hex").slice(0, 27);
}

/** paymentGateway is a distinct UPG enum, not the callback purchase `type`. */
export function expectedDigipayPaymentGateway(type: DigipayPurchaseType): number | undefined {
  const expected: Partial<Record<DigipayPurchaseType, number>> = {
    5: 4,  // Credit
    11: 3, // Wallet
    13: 10, // BNPL
  };
  return expected[type];
}

function getCredentials() {
  const clientId = requiredEnv("DIGIPAY_CLIENT_ID");
  const clientSecret = requiredEnv("DIGIPAY_CLIENT_SECRET");
  const username = requiredEnv("DIGIPAY_USERNAME");
  const password = requiredEnv("DIGIPAY_PASSWORD");
  const basic = Buffer.from(clientId + ":" + clientSecret, "utf8").toString("base64");
  return { username, password, basic };
}

async function parseJson<T>(response: Response): Promise<T | null> {
  return response.json().catch(() => null) as Promise<T | null>;
}

async function authenticate(grant: "password" | "refresh_token"): Promise<TokenCache> {
  const credentials = getCredentials();
  const body = new FormData();
  body.set("grant_type", grant);

  if (grant === "password") {
    body.set("username", credentials.username);
    body.set("password", credentials.password);
  } else {
    if (!tokenCache?.refreshToken) {
      return authenticate("password");
    }
    body.set("refresh_token", tokenCache.refreshToken);
  }

  let response: Response;
  try {
    response = await fetch(getDigipayBaseUrl() + "/oauth/token", {
      method: "POST",
      headers: { Authorization: "Basic " + credentials.basic },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new DigipayError("ارتباط امن با سرویس احراز هویت دیجی‌پی برقرار نشد.", {
      code: "DIGIPAY_AUTH_NETWORK",
      retryable: true,
    });
  }

  const data = await parseJson<DigipayTokenResponse & Record<string, unknown>>(response);
  if (!response.ok || !data?.access_token) {
    throw new DigipayError(
      response.status === 401
        ? "اطلاعات احراز هویت دیجی‌پی پذیرفته نشد؛ نام کاربری، رمز عبور و مشخصات کلاینت را بررسی کنید."
        : "دریافت توکن دیجی‌پی ناموفق بود. پاسخ سرویس با موفقیت دریافت نشد.",
      {
        code: response.status === 401 ? "DIGIPAY_AUTH_REJECTED" : "DIGIPAY_AUTH_FAILED",
        retryable: response.status >= 500 || response.status === 429,
        httpStatus: response.status,
      },
    );
  }

  const expiresIn = Number(data.expires_in);
  const lifetimeMs = Number.isFinite(expiresIn) && expiresIn > 0
    ? expiresIn * 1000
    : 3_599_000;

  return {
    accessToken: data.access_token,
    refreshToken: typeof data.refresh_token === "string" ? data.refresh_token : null,
    expiresAt: Date.now() + lifetimeMs,
  };
}

async function getAccessToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && tokenCache && tokenCache.expiresAt - TOKEN_SKEW_MS > Date.now()) {
    return tokenCache.accessToken;
  }
  if (tokenPromise) return tokenPromise;

  tokenPromise = (async () => {
    let next: TokenCache;
    if (tokenCache?.refreshToken) {
      try {
        next = await authenticate("refresh_token");
      } catch {
        next = await authenticate("password");
      }
    } else {
      next = await authenticate("password");
    }
    tokenCache = next;
    return next.accessToken;
  })();

  try {
    return await tokenPromise;
  } finally {
    tokenPromise = null;
  }
}

async function digipayJsonRequest<T>(
  path: string,
  body: unknown,
  retryUnauthorized = true,
): Promise<T> {
  const token = await getAccessToken();
  let response: Response;

  try {
    response = await fetch(getDigipayBaseUrl() + path, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json; charset=UTF-8",
        Accept: "application/json",
        Agent: "WEB",
        "Digipay-Version": UPG_VERSION,
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new DigipayError("ارتباط با سرویس پرداخت دیجی‌پی برقرار نشد؛ وضعیت سفارش باید قبل از تلاش دوباره بررسی شود.", {
      code: "DIGIPAY_API_NETWORK",
      retryable: true,
    });
  }

  if (response.status === 401 && retryUnauthorized) {
    tokenCache = null;
    await getAccessToken(true);
    return digipayJsonRequest<T>(path, body, false);
  }

  const data = await parseJson<T & { result?: DigipayApiResult }>(response);
  if (!response.ok || !data) {
    throw new DigipayError("سرویس دیجی‌پی پاسخ معتبر نداد.", {
      code: "DIGIPAY_API_HTTP_ERROR",
      retryable: response.status >= 500 || response.status === 429,
      httpStatus: response.status,
    });
  }
  return data;
}


export async function testDigipayConnection(): Promise<{
  environment: DigipayEnvironment;
  tokenValidForSeconds: number;
}> {
  // On a fresh server instance this authenticates with the four merchant
  // credentials. A warm instance may reuse a valid token or refresh token.
  await getAccessToken();
  const remainingMs = Math.max(0, (tokenCache?.expiresAt ?? Date.now()) - Date.now());
  return {
    environment: readEnvironment(),
    tokenValidForSeconds: Math.floor(remainingMs / 1000),
  };
}

export async function createDigipayTicket(input: {
  providerId: string;
  amount: number;
  cellNumber: string;
  callbackUrl: string;
  basketItems: DigipayBasketItem[];
}): Promise<{ ticket: string; redirectUrl: string; result: DigipayApiResult }> {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    throw new DigipayError("مبلغ سفارش برای ایجاد تیکت دیجی‌پی معتبر نیست.", {
      code: "DIGIPAY_AMOUNT_INVALID",
    });
  }
  if (!input.providerId.trim() || input.providerId.length > 100) {
    throw new DigipayError("شناسه پیگیری درخواست دیجی‌پی معتبر نیست.", {
      code: "DIGIPAY_PROVIDER_ID_INVALID",
    });
  }
  if (!Array.isArray(input.basketItems) || input.basketItems.length === 0) {
    throw new DigipayError("اقلام سبد خرید دیجی‌پی کامل نیست.", {
      code: "DIGIPAY_BASKET_EMPTY",
    });
  }

  const callback = new URL(input.callbackUrl);
  if (callback.protocol !== "https:" && process.env.NODE_ENV === "production") {
    throw new DigipayError("نشانی بازگشت دیجی‌پی باید HTTPS باشد.", { code: "DIGIPAY_CALLBACK_INVALID" });
  }
  if (!/^09\d{9}$/.test(input.cellNumber)) {
    throw new DigipayError("شماره همراه سفارش برای دیجی‌پی معتبر نیست.", {
      code: "DIGIPAY_PHONE_INVALID",
    });
  }

  const data = await digipayJsonRequest<DigipayTicketResponse>(
    "/tickets/business?type=11",
    {
      cellNumber: input.cellNumber,
      amount: input.amount,
      providerId: input.providerId,
      callbackUrl: callback.toString(),
      basketDetailsDto: {
        basketId: buildDigipayBasketId(input.providerId),
        items: input.basketItems,
      },
    },
  );

  if (data.result?.status !== 0 || !data.ticket || !data.redirectUrl) {
    throw new DigipayError(
      data.result?.message || "دیجی‌پی نتوانست تیکت خرید را ایجاد کند.",
      {
        code: "DIGIPAY_TICKET_REJECTED",
        retryable: false,
      },
    );
  }

  const redirect = validateDigipayRedirectUrl(data.redirectUrl);
  return { ticket: data.ticket, redirectUrl: redirect.toString(), result: data.result };
}

export async function verifyDigipayPurchase(input: {
  trackingCode: string;
  providerId: string;
  type: DigipayPurchaseType;
}): Promise<DigipayVerifyResponse> {
  return digipayJsonRequest<DigipayVerifyResponse>(
    "/purchases/verify?type=" + input.type,
    { trackingCode: input.trackingCode, providerId: input.providerId },
  );
}

export async function deliverDigipayPurchase(input: {
  trackingCode: string;
  type: 5 | 13;
  invoiceNumber: string;
  deliveryDate: number;
  products: string[];
}): Promise<DigipayApiResult> {
  const data = await digipayJsonRequest<{ result?: DigipayApiResult }>(
    "/purchases/deliver?type=" + input.type,
    {
      deliveryDate: input.deliveryDate,
      invoiceNumber: input.invoiceNumber,
      trackingCode: input.trackingCode,
      products: input.products,
    },
  );
  if (data.result?.status !== 0) {
    throw new DigipayError(data.result?.message || "ثبت تحویل خرید در دیجی‌پی ناموفق بود.", {
      code: "DIGIPAY_DELIVERY_REJECTED",
      retryable: false,
    });
  }
  return data.result;
}

export function validateDigipayRedirectUrl(raw: string): URL {
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    throw new DigipayError("نشانی بازگشت از درگاه دیجی‌پی معتبر نیست.", {
      code: "DIGIPAY_REDIRECT_INVALID",
    });
  }

  // Only DigiPay's documented customer web-pay hosts are accepted.
  // Do not trust arbitrary subdomains under the provider's parent domains.
  const allowedHosts = new Set(["www.mydigipay.com", "web.mydigipay.com", "uatweb.mydigipay.info"]);
  const hostAllowed = allowedHosts.has(target.hostname.toLowerCase());
  if (
    target.protocol !== "https:"
    || !hostAllowed
    || target.username
    || target.password
    || !target.pathname.startsWith("/web-pay/")
  ) {
    throw new DigipayError("نشانی مقصد دیجی‌پی خارج از دامنه امن مورد انتظار است.", {
      code: "DIGIPAY_REDIRECT_INVALID",
    });
  }
  return target;
}
