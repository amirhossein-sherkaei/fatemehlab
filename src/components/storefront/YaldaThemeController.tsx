'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const THEME_CLASS = 'fbl-yalda-night-1405';
const YALDA_COLOR = '#183f37';
const STORE_COLOR = '#c61d70';

function applyTheme(enabled: boolean) {
  document.body.classList.toggle(THEME_CLASS, enabled);
  const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (themeColor) themeColor.content = enabled ? YALDA_COLOR : STORE_COLOR;
}

export default function YaldaThemeController() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname?.startsWith('/admin')) {
      applyTheme(false);
      return;
    }

    let active = true;
    fetch('/api/seasonal/yalda-theme', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Theme settings unavailable');
        return response.json();
      })
      .then((result: { enabled?: unknown }) => {
        if (!active || typeof result.enabled !== 'boolean') return;
        applyTheme(result.enabled);
      })
      .catch(() => {
        // Keep the server-rendered default on transient errors.
      });

    return () => { active = false; };
  }, [pathname]);

  return null;
}
