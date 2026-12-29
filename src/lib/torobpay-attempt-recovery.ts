export const TOROBPAY_UNOPENED_RETRY_WINDOW_MS = 20 * 60 * 1000;

export type TorobPayAttemptRecoveryInput = {
  provider: string;
  status: string;
  gatewayMessage: string | null;
  updatedAt: Date | string | null;
};

function getFailureCode(message: string | null): string {
  if (!message) return "";
  const trimmed = message.trim();
  if (!trimmed.startsWith("{")) return trimmed;
  try {
    const parsed = JSON.parse(trimmed) as { code?: unknown; errorCode?: unknown };
    if (typeof parsed.errorCode === "string") return parsed.errorCode;
    return typeof parsed.code === "string" ? parsed.code : "";
  } catch {
    return "";
  }
}

/**
 * Retry only a TorobPay request that was rejected locally before redirecting
 * the customer. The provider order is NEW and its 15-minute entry window has
 * elapsed; a 20-minute local buffer avoids creating overlapping attempts.
 */
export function isExpiredUnopenedTorobPayAttempt(
  attempt: TorobPayAttemptRecoveryInput,
  now = Date.now(),
): boolean {
  if (attempt.provider !== "torobpay" || attempt.status !== "unknown") return false;
  if (getFailureCode(attempt.gatewayMessage) !== "TOROBPAY_UNTRUSTED_PAYMENT_URL") return false;
  if (!attempt.updatedAt) return false;

  const failureRecordedAt = attempt.updatedAt instanceof Date
    ? attempt.updatedAt.getTime()
    : new Date(attempt.updatedAt).getTime();
  return Number.isFinite(failureRecordedAt) && now - failureRecordedAt >= TOROBPAY_UNOPENED_RETRY_WINDOW_MS;
}