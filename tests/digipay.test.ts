import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDigipayBasketItems,
  buildDigipayBasketId,
  buildDigipayDeliveryProducts,
  expectedDigipayPaymentGateway,
  createDigipayTicket,
  deliverDigipayPurchase,
  DigipayError,
  getDigipayBaseUrl,
  isDigipayPaymentsEnabled,
  testDigipayConnection,
  validateDigipayRedirectUrl,
  verifyDigipayPurchase,
} from '../src/lib/digipay';

const ENV_KEYS = [
  'DIGIPAY_CLIENT_ID',
  'DIGIPAY_CLIENT_SECRET',
  'DIGIPAY_USERNAME',
  'DIGIPAY_PASSWORD',
  'DIGIPAY_ENV',
  'DIGIPAY_PAYMENTS_ENABLED',
  'DIGIPAY_DEFAULT_BRAND_ID',
  'DIGIPAY_DEFAULT_BRAND',
  'DIGIPAY_BRAND_MAP_JSON',
  'DIGIPAY_PRODUCT_TYPE_MAP_JSON',
  'DIGIPAY_DEFAULT_PRODUCT_TYPE',
] as const;

function withEnvironment(values: Record<string, string>, run: () => void): void {
  const previous = new Map<string, string | undefined>();
  for (const key of ENV_KEYS) {
    previous.set(key, process.env[key]);
    delete process.env[key];
  }
  Object.assign(process.env, values);
  try {
    run();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function configuredBasketEnvironment(): Record<string, string> {
  return {
    DIGIPAY_PRODUCT_TYPE_MAP_JSON: JSON.stringify({ skincare: '2' }),
    DIGIPAY_DEFAULT_PRODUCT_TYPE: '2',
  };
}

test('selects the UAT API by default and the live API only when explicitly configured', () => {
  withEnvironment({}, () => {
    assert.equal(getDigipayBaseUrl(), 'https://uat.mydigipay.info/digipay/api');
  });
  withEnvironment({ DIGIPAY_ENV: 'live' }, () => {
    assert.equal(getDigipayBaseUrl(), 'https://api.mydigipay.com/digipay/api');
  });
  withEnvironment({ DIGIPAY_ENV: 'production' }, () => {
    assert.throws(() => getDigipayBaseUrl(), DigipayError);
  });
});

test('keeps DigiPay customer checkout disabled unless explicitly enabled', () => {
  withEnvironment({}, () => assert.equal(isDigipayPaymentsEnabled(), false));
  withEnvironment({ DIGIPAY_PAYMENTS_ENABLED: 'false' }, () => assert.equal(isDigipayPaymentsEnabled(), false));
  withEnvironment({ DIGIPAY_PAYMENTS_ENABLED: '1' }, () => assert.equal(isDigipayPaymentsEnabled(), false));
  withEnvironment({ DIGIPAY_PAYMENTS_ENABLED: 'true' }, () => assert.equal(isDigipayPaymentsEnabled(), true));
  withEnvironment({ DIGIPAY_PAYMENTS_ENABLED: 'TRUE' }, () => assert.equal(isDigipayPaymentsEnabled(), true));
});

test('maps actual catalog identifiers into the required UPG basket structure', () => {
  withEnvironment(configuredBasketEnvironment(), () => {
    const basket = buildDigipayBasketItems([{
      productCode: 'FBL-SKU-001',
      brandKey: 'فاطمه بیوتی',
      categoryKey: 'SKINCARE',
      count: 2,
    }]);

    assert.deepEqual(basket, [{
      productCode: 'FBL-SKU-001',
      brand: 'فاطمه بیوتی',
      productType: 2,
      count: 2,
    }]);
  });
});

test('creates a deterministic UPG basket identifier within the 30-character limit', () => {
  const first = buildDigipayBasketId('provider-order-001');
  assert.equal(first, buildDigipayBasketId('provider-order-001'));
  assert.equal(first.length, 30);
  assert.match(first, /^fbl[a-f0-9]{27}$/);
  assert.notEqual(first, buildDigipayBasketId('provider-order-002'));
  assert.throws(() => buildDigipayBasketId(''), DigipayError);
});

test('builds the Delivery product list from Persian names and selected variant models', () => {
  assert.deepEqual(buildDigipayDeliveryProducts([{
    name: 'کرم آبرسان فاطمه بیوتی',
    quantity: 2,
    option1Name: 'حجم',
    option1Value: '۵۰ میلی‌لیتر',
    option2Name: null,
    option2Value: null,
  }]), ['کرم آبرسان فاطمه بیوتی — حجم: ۵۰ میلی‌لیتر']);

  assert.throws(
    () => buildDigipayDeliveryProducts([{ name: null, quantity: 1, option1Name: null, option1Value: null, option2Name: null, option2Value: null }]),
    (error: unknown) => error instanceof DigipayError && error.code === 'DIGIPAY_DELIVERY_PRODUCT_INVALID',
  );
});

test('maps callback purchase type to the separate UPG paymentGateway enum', () => {
  assert.equal(expectedDigipayPaymentGateway(5), 4);
  assert.equal(expectedDigipayPaymentGateway(11), 3);
  assert.equal(expectedDigipayPaymentGateway(13), 10);
  assert.equal(expectedDigipayPaymentGateway(24), undefined);
});

test('fails closed for missing basket data and preserves real product brand names', () => {
  withEnvironment(configuredBasketEnvironment(), () => {
    assert.throws(
      () => buildDigipayBasketItems([{
        productCode: '',
        brandKey: 'فاطمه بیوتی',
        categoryKey: 'SKINCARE',
        count: 1,
      }]),
      (error: unknown) => error instanceof DigipayError && error.code === 'DIGIPAY_BASKET_PRODUCT_CODE_INVALID',
    );

    assert.throws(
      () => buildDigipayBasketItems([{
        productCode: 'FBL-SKU-002',
        brandKey: null,
        categoryKey: 'SKINCARE',
        count: 1,
      }]),
      (error: unknown) => error instanceof DigipayError && error.code === 'DIGIPAY_BASKET_BRAND_MISSING',
    );

    const unmapped = buildDigipayBasketItems([{
      productCode: 'FBL-SKU-003',
      brandKey: 'Brand Without Override',
      categoryKey: 'SKINCARE',
      count: 1,
    }]);
    assert.equal(unmapped[0].brand, 'Brand Without Override');
  });
});

test('allows only HTTPS DigiPay web-pay redirect URLs', () => {
  assert.equal(
    validateDigipayRedirectUrl('https://uatweb.mydigipay.info/web-pay/tgs/ticket-123').toString(),
    'https://uatweb.mydigipay.info/web-pay/tgs/ticket-123',
  );
  assert.equal(
    validateDigipayRedirectUrl('https://web.mydigipay.com/web-pay/tgs/ticket-456').toString(),
    'https://web.mydigipay.com/web-pay/tgs/ticket-456',
  );
  assert.equal(
    validateDigipayRedirectUrl('https://www.mydigipay.com/web-pay/tgs/ticket-789').toString(),
    'https://www.mydigipay.com/web-pay/tgs/ticket-789',
  );

  for (const unsafe of [
    'http://web.mydigipay.com/web-pay/tgs/123',
    'https://mydigipay.com.attacker.example/web-pay/tgs/123',
    'https://evil.example/web-pay/tgs/123',
    'https://web.mydigipay.com/not-web-pay/123',
    'https://user:pass@web.mydigipay.com/web-pay/tgs/123',
  ]) {
    assert.throws(() => validateDigipayRedirectUrl(unsafe), DigipayError);
  }
});

test('authenticates with Basic client credentials and submits ticket, verify and delivery requests', async () => {
  const oldFetch = globalThis.fetch;
  const previous = new Map<string, string | undefined>();
  for (const key of ENV_KEYS) {
    previous.set(key, process.env[key]);
    delete process.env[key];
  }
  Object.assign(process.env, {
    ...configuredBasketEnvironment(),
    DIGIPAY_CLIENT_ID: 'test-client-id',
    DIGIPAY_CLIENT_SECRET: 'test-client-secret',
    DIGIPAY_USERNAME: 'test-username',
    DIGIPAY_PASSWORD: 'test-password',
    DIGIPAY_ENV: 'uat',
  });

  const requests: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    requests.push({ url, init });

    if (url.endsWith('/oauth/token')) {
      const form = init?.body as FormData;
      assert.equal(init?.method, 'POST');
      assert.equal((init?.headers as Record<string, string>).Authorization,
        'Basic ' + Buffer.from('test-client-id:test-client-secret').toString('base64'));
      assert.equal(form.get('username'), 'test-username');
      assert.equal(form.get('password'), 'test-password');
      assert.equal(form.get('grant_type'), 'password');

      return new Response(JSON.stringify({
        access_token: 'fake-access-token',
        refresh_token: 'fake-refresh-token',
        token_type: 'bearer',
        expires_in: 3599,
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (url.endsWith('/tickets/business?type=11')) {
      const headers = init?.headers as Record<string, string>;
      assert.equal(headers.Authorization, 'Bearer fake-access-token');
      assert.equal(headers.Agent, 'WEB');
      assert.equal(headers['Digipay-Version'], '2022-02-02');
      assert.equal(headers['Content-Type'], 'application/json; charset=UTF-8');

      const payload = JSON.parse(String(init?.body)) as {
        cellNumber: string;
        amount: number;
        providerId: string;
        callbackUrl: string;
        basketDetailsDto: { basketId: string; items: Array<Record<string, unknown>> };
      };
      assert.equal(payload.cellNumber, '09123456789');
      assert.equal(payload.amount, 12_500_000);
      assert.equal(payload.providerId, 'provider-order-001');
      assert.equal(payload.callbackUrl, 'https://preview.example/api/digipay/payment/callback');
      assert.equal(payload.basketDetailsDto.basketId, buildDigipayBasketId('provider-order-001'));
      assert.ok(payload.basketDetailsDto.basketId.length <= 30);
      assert.equal(payload.basketDetailsDto.items[0].productCode, 'FBL-SKU-001');

      return new Response(JSON.stringify({
        result: { status: 0, message: 'ok', level: 'INFO' },
        ticket: 'v2:ticket-123',
        redirectUrl: 'https://uatweb.mydigipay.info/web-pay/tgs/v2:ticket-123',
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (url.endsWith('/purchases/verify?type=5')) {
      const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      assert.deepEqual(payload, { trackingCode: 'tracking-123', providerId: 'provider-order-001' });
      return new Response(JSON.stringify({
        result: { status: 0, message: 'ok', level: 'INFO' },
        trackingCode: 'tracking-123',
        providerId: 'provider-order-001',
        amount: '12500000',
        paymentGateway: 4,
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (url.endsWith('/purchases/deliver?type=5')) {
      const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      assert.equal(payload.trackingCode, 'tracking-123');
      assert.equal(payload.invoiceNumber, 'FBL-INV-001');
      assert.equal(payload.deliveryDate, 1_700_000_000_000);
      assert.deepEqual(payload.products, ['FBL-SKU-001']);
      return new Response(JSON.stringify({
        result: { status: 0, message: 'ok', level: 'INFO' },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    throw new Error('Unexpected mocked DigiPay endpoint: ' + url);
  }) as typeof fetch;

  try {
    // This is the first integration step: authenticate with the four
    // credentials only, without requiring catalog IDs or creating a ticket.
    const connection = await testDigipayConnection();
    assert.equal(connection.environment, 'uat');
    assert.ok(connection.tokenValidForSeconds > 0);
    assert.equal(requests.filter((request) => request.url.includes('/tickets/')).length, 0);

    const basketItems = buildDigipayBasketItems([{
      productCode: 'FBL-SKU-001',
      brandKey: 'fatemeh-brand',
      categoryKey: 'skincare',
      count: 1,
    }]);
    const ticket = await createDigipayTicket({
      providerId: 'provider-order-001',
      amount: 12_500_000,
      cellNumber: '09123456789',
      callbackUrl: 'https://preview.example/api/digipay/payment/callback',
      basketItems,
    });
    assert.equal(ticket.ticket, 'v2:ticket-123');
    assert.equal(ticket.redirectUrl, 'https://uatweb.mydigipay.info/web-pay/tgs/v2:ticket-123');

    const verified = await verifyDigipayPurchase({
      trackingCode: 'tracking-123',
      providerId: 'provider-order-001',
      type: 5,
    });
    assert.equal(verified.result?.status, 0);
    assert.equal(Number(verified.amount), 12_500_000);

    const delivered = await deliverDigipayPurchase({
      trackingCode: 'tracking-123',
      type: 5,
      invoiceNumber: 'FBL-INV-001',
      deliveryDate: 1_700_000_000_000,
      products: ['FBL-SKU-001'],
    });
    assert.equal(delivered.status, 0);
    assert.equal(requests.filter((request) => request.url.endsWith('/oauth/token')).length, 1);
    assert.equal(requests.length, 4);
  } finally {
    globalThis.fetch = oldFetch;
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
