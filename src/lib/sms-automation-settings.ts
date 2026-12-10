export const SMS_EVENT_KEYS = [
  'adminNewOrder', 'adminPaymentConfirmed', 'adminCancelledOrder', 'adminHighValueOrder',
  'adminLowStock', 'adminOutOfStock', 'adminNewTicket', 'adminLowCredit', 'adminPaymentFailure', 'adminOrderStatusChanged', 'adminUnpaidOrder', 'adminDailySummary',
  'customerOrderReceived', 'customerPaymentConfirmed', 'customerPaymentFailed', 'customerProcessing', 'customerShipped',
  'customerDelivered', 'customerCancelled', 'customerRefunded', 'customerSupportReply', 'customerBackInStock',
] as const;
export type SmsEventKey = (typeof SMS_EVENT_KEYS)[number];

export const SMS_TEMPLATE_KEYS = [
  'orderReceived', 'paymentConfirmed', 'paymentFailed', 'processing', 'shipped', 'delivered',
  'cancelled', 'refunded', 'supportReply', 'backInStock',
] as const;
export type SmsTemplateKey = (typeof SMS_TEMPLATE_KEYS)[number];

export type SmsAutomationSettings = {
  enabled: boolean;
  adminPhones: string[];
  events: Record<SmsEventKey, boolean>;
  thresholds: { lowStock: number; highValueToman: number; unpaidOrderAfterMinutes: number; creditLowRemainingSms: number };
  dailyReport: { enabled: boolean; hour: number };
  templateIds: Record<SmsTemplateKey, number | null>;
};

const DEFAULT_EVENTS: Record<SmsEventKey, boolean> = {
  adminNewOrder: true,
  adminPaymentConfirmed: true,
  adminCancelledOrder: true,
  adminHighValueOrder: true,
  adminLowStock: true,
  adminOutOfStock: true,
  adminNewTicket: true,
  adminLowCredit: true,
  adminPaymentFailure: true,
  adminOrderStatusChanged: true,
  adminUnpaidOrder: true,
  adminDailySummary: false,
  customerOrderReceived: true,
  customerPaymentConfirmed: true,
  customerPaymentFailed: true,
  customerProcessing: true,
  customerShipped: true,
  customerDelivered: true,
  customerCancelled: true,
  customerRefunded: true,
  customerSupportReply: true,
  customerBackInStock: true,
};

const DEFAULT_TEMPLATES: Record<SmsTemplateKey, number | null> = {
  orderReceived: null,
  paymentConfirmed: null,
  paymentFailed: null,
  processing: null,
  shipped: null,
  delivered: null,
  cancelled: null,
  refunded: null,
  supportReply: null,
  backInStock: null,
};

export const DEFAULT_SMS_SETTINGS: SmsAutomationSettings = {
  enabled: false,
  adminPhones: [],
  events: DEFAULT_EVENTS,
  thresholds: { lowStock: 5, highValueToman: 3_000_000, unpaidOrderAfterMinutes: 60, creditLowRemainingSms: 100 },
  dailyReport: { enabled: false, hour: 21 },
  templateIds: DEFAULT_TEMPLATES,
};

function normalizeDigits(value: unknown): string {
  return String(value ?? '')
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/\D/g, '');
}

export function normalizeIranMobile(value: unknown): string {
  const digits = normalizeDigits(value);
  if (/^09\d{9}$/.test(digits)) return digits;
  if (/^989\d{9}$/.test(digits)) return `0${digits.slice(2)}`;
  if (/^9\d{9}$/.test(digits)) return `0${digits}`;
  return '';
}

function positiveId(value: unknown): number | null {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

export function parseSmsAutomationSettings(value: unknown): SmsAutomationSettings {
  const input = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {};
  const events = { ...DEFAULT_EVENTS };
  if (input.events && typeof input.events === 'object') {
    for (const key of SMS_EVENT_KEYS) if (typeof input.events[key] === 'boolean') events[key] = input.events[key];
  }
  const templateIds = { ...DEFAULT_TEMPLATES };
  if (input.templateIds && typeof input.templateIds === 'object') {
    for (const key of SMS_TEMPLATE_KEYS) templateIds[key] = positiveId(input.templateIds[key]);
  }
  const rawPhones = Array.isArray(input.adminPhones) ? input.adminPhones : [];
  const adminPhones = [...new Set(rawPhones.map(normalizeIranMobile).filter(Boolean))].slice(0, 5);
  const thresholds = input.thresholds && typeof input.thresholds === 'object' ? input.thresholds : {};
  const daily = input.dailyReport && typeof input.dailyReport === 'object' ? input.dailyReport : {};
  const lowStock = Number(thresholds.lowStock);
  const highValueToman = Number(thresholds.highValueToman);
  const hour = Number(daily.hour);
  return {
    enabled: input.enabled === true,
    adminPhones,
    events,
    thresholds: {
      lowStock: Number.isInteger(lowStock) ? Math.min(1000, Math.max(0, lowStock)) : 5,
      highValueToman: Number.isSafeInteger(highValueToman) ? Math.min(2_000_000_000, Math.max(0, highValueToman)) : 3_000_000,
      unpaidOrderAfterMinutes: Number.isInteger(Number(thresholds.unpaidOrderAfterMinutes)) ? Math.min(1440, Math.max(15, Number(thresholds.unpaidOrderAfterMinutes))) : 60,
      creditLowRemainingSms: Number.isInteger(Number(thresholds.creditLowRemainingSms)) ? Math.min(1_000_000, Math.max(0, Number(thresholds.creditLowRemainingSms))) : 100,
    },
    dailyReport: { enabled: daily.enabled === true, hour: Number.isInteger(hour) ? Math.min(23, Math.max(0, hour)) : 21 },
    templateIds,
  };
}
