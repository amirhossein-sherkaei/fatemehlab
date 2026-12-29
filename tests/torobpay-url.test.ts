import assert from "node:assert/strict";
import test from "node:test";
import { getTrustedTorobPayPaymentUrl } from "../src/lib/torobpay-url";

test("accepts the TorobPay root and official payment subdomains over HTTPS", () => {
  for (const value of [
    "https://torobpay.com/pay/abc123",
    "https://cpg.torobpay.com/payment/abc123",
    "https://payment.torobpay.com/pay/abc123",
    "https://secure.checkout.torobpay.com/pay/abc123",
  ]) {
    assert.equal(getTrustedTorobPayPaymentUrl(value), new URL(value).toString());
  }
});

test("rejects non-HTTPS and non-TorobPay destinations", () => {
  for (const value of [
    "http://payment.torobpay.com/pay/abc123",
    "https://example.com/pay/abc123",
    "https://torobpay.com.example.org/pay/abc123",
    "https://not-torobpay.com/pay/abc123",
  ]) {
    assert.throws(() => getTrustedTorobPayPaymentUrl(value), /Untrusted TorobPay payment URL/);
  }
});

test("accepts the exact API hostname configured for this merchant", () => {
  const value = "https://gateway.merchant.example/pay/abc123";
  assert.equal(getTrustedTorobPayPaymentUrl(value, "gateway.merchant.example"), new URL(value).toString());
  assert.throws(() => getTrustedTorobPayPaymentUrl(value), /Untrusted TorobPay payment URL/);
});

test("accepts only exact additional payment hosts configured by the merchant", () => {
  const previous = process.env.TOROBPAY_PAYMENT_ALLOWED_HOSTS;
  process.env.TOROBPAY_PAYMENT_ALLOWED_HOSTS = "payments.checkout.example, billing.merchant.example";
  try {
    const value = "https://payments.checkout.example/pay/abc123";
    assert.equal(getTrustedTorobPayPaymentUrl(value), new URL(value).toString());
    assert.throws(
      () => getTrustedTorobPayPaymentUrl("https://evilpayments.checkout.example/pay/abc123"),
      /Untrusted TorobPay payment URL/,
    );
  } finally {
    if (previous === undefined) delete process.env.TOROBPAY_PAYMENT_ALLOWED_HOSTS;
    else process.env.TOROBPAY_PAYMENT_ALLOWED_HOSTS = previous;
  }
});

test("rejects credentials and non-standard ports even on TorobPay hosts", () => {
  assert.throws(() => getTrustedTorobPayPaymentUrl("https://user:pass@payment.torobpay.com/pay/abc"));
  assert.throws(() => getTrustedTorobPayPaymentUrl("https://payment.torobpay.com:8443/pay/abc"));
});

test("rejects empty and malformed redirect values", () => {
  assert.throws(() => getTrustedTorobPayPaymentUrl(""));
  assert.throws(() => getTrustedTorobPayPaymentUrl("not a url"));
});