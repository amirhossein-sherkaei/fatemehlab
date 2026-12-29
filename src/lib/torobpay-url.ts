const TOROBPAY_PAYMENT_DOMAIN = "torobpay.com";

function normalizeHostname(value: string): string {
  return value.trim().toLowerCase().replace(/\.$/, "");
}

/**
 * Validate the hosted payment URL returned by TorobPay CPG.
 * Accept only HTTPS on torobpay.com subdomains, the configured API hostname,
 * or exact extra hostnames supplied by TorobPay in the server-side allowlist.
 */
export function getTrustedTorobPayPaymentUrl(value: string, configuredApiHostname?: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("Missing TorobPay payment URL");
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid TorobPay payment URL");
  }

  const hostname = normalizeHostname(url.hostname);
  const configuredHost = typeof configuredApiHostname === "string"
    ? normalizeHostname(configuredApiHostname)
    : "";
  const explicitHosts = (process.env.TOROBPAY_PAYMENT_ALLOWED_HOSTS || "")
    .split(",")
    .map(normalizeHostname)
    .filter((host) => host !== "" && /^(?:[a-z0-9-]+\.)*[a-z0-9-]+$/.test(host));
  const trustedHost = hostname === TOROBPAY_PAYMENT_DOMAIN
    || hostname.endsWith(`.${TOROBPAY_PAYMENT_DOMAIN}`)
    || (configuredHost !== "" && hostname === configuredHost)
    || explicitHosts.includes(hostname);

  if (
    url.protocol !== "https:" ||
    !trustedHost ||
    url.port !== "" ||
    url.username !== "" ||
    url.password !== ""
  ) {
    throw new Error("Untrusted TorobPay payment URL");
  }

  return url.toString();
}