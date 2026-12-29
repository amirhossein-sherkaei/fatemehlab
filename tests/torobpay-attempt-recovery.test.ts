import assert from "node:assert/strict";
import test from "node:test";
import {
  isExpiredUnopenedTorobPayAttempt,
  TOROBPAY_UNOPENED_RETRY_WINDOW_MS,
} from "../src/lib/torobpay-attempt-recovery";

const now = Date.parse("2026-12-29T20:00:00.000Z");
const base = {
  provider: "torobpay",
  status: "unknown",
  gatewayMessage: JSON.stringify({ errorCode: "TOROBPAY_UNTRUSTED_PAYMENT_URL", reconciliationRequired: true }),
  updatedAt: new Date(now - TOROBPAY_UNOPENED_RETRY_WINDOW_MS - 1),
};

test("recovers an unopened TorobPay request only after the 20-minute safety window", () => {
  assert.equal(isExpiredUnopenedTorobPayAttempt(base, now), true);
  assert.equal(isExpiredUnopenedTorobPayAttempt({
    ...base,
    updatedAt: new Date(now - TOROBPAY_UNOPENED_RETRY_WINDOW_MS + 1),
  }, now), false);
});

test("reads the stored errorCode and supports the legacy raw code", () => {
  assert.equal(isExpiredUnopenedTorobPayAttempt({ ...base, gatewayMessage: JSON.stringify({ code: "TOROBPAY_UNTRUSTED_PAYMENT_URL" }) }, now), true);
  assert.equal(isExpiredUnopenedTorobPayAttempt({ ...base, gatewayMessage: "TOROBPAY_UNTRUSTED_PAYMENT_URL" }, now), true);
});

test("never recovers another provider, another error, or a non-unknown attempt", () => {
  assert.equal(isExpiredUnopenedTorobPayAttempt({ ...base, provider: "zibal" }, now), false);
  assert.equal(isExpiredUnopenedTorobPayAttempt({ ...base, gatewayMessage: JSON.stringify({ errorCode: "NETWORK_TIMEOUT" }) }, now), false);
  assert.equal(isExpiredUnopenedTorobPayAttempt({ ...base, status: "awaiting_customer" }, now), false);
  assert.equal(isExpiredUnopenedTorobPayAttempt({ ...base, status: "failed" }, now), false);
});

test("does not recover an attempt with a missing or invalid updatedAt", () => {
  assert.equal(isExpiredUnopenedTorobPayAttempt({ ...base, updatedAt: null }, now), false);
  assert.equal(isExpiredUnopenedTorobPayAttempt({ ...base, updatedAt: "not-a-date" }, now), false);
});