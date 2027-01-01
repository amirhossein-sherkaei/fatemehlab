import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const component = readFileSync('src/components/storefront/BottomNav.tsx', 'utf8');
const styles = readFileSync('src/app/homepage-atelier.css', 'utf8');

test('Aurora navigation preserves all six existing destinations and route matching', () => {
  for (const route of ["'/'", "'/products'", "'/journal'", "'/cart'", "'/track'", "'/account'"]) {
    assert.ok(component.includes(`href: ${route}`), `missing destination ${route}`);
  }
  assert.ok(component.includes('usePathname'));
  assert.ok(component.includes('aria-current={active ? \'page\' : undefined}'));
});

test('navigation keeps the existing hidden-route behavior and real cart store', () => {
  for (const route of ["pathname.startsWith('/admin')", "pathname === '/checkout'", "pathname.startsWith('/account')", 'isProductDetail']) {
    assert.ok(component.includes(route), `missing guard ${route}`);
  }
  assert.ok(component.includes("useCartStore((state) => state.items)"));
  assert.ok(component.includes('item.quantity'));
  assert.ok(component.includes('hasObservedCart'));
});

test('Aurora glass, responsive safe area, route indicator and reduced motion are present', () => {
  for (const selector of [
    '.fbl-aurora-nav__surface',
    '.fbl-aurora-nav__indicator',
    '.fbl-aurora-nav__item.is-prism-pulsing',
    '.fbl-aurora-nav__badge',
    'env(safe-area-inset-bottom',
    'prefers-reduced-motion: reduce',
  ]) {
    assert.ok(styles.includes(selector), `missing style target ${selector}`);
  }
  assert.ok(styles.includes('grid-template-columns: repeat(6, minmax(0, 1fr))'));
  assert.ok(styles.includes('@media (max-width: 359px)'));
});
