'use client';

import { Analytics as VercelAnalytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';

/**
 * Vercel telemetry for public storefront traffic.
 * Internal admin and checkout routes are excluded from page-view analytics.
 */
export default function VercelTelemetry() {
  return (
    <>
      <VercelAnalytics
        beforeSend={(event) => {
          try {
            const pathname = new URL(event.url, window.location.origin).pathname;
            if (/^\/(?:admin|checkout)(?:\/|$)/.test(pathname)) return null;
          } catch {
            // Fail closed rather than sending an event with an invalid URL.
            return null;
          }

          return event;
        }}
      />
      <SpeedInsights />
    </>
  );
}
