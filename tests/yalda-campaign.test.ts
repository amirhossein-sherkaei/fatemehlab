import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_YALDA_CAMPAIGN_PAGE, normalizeYaldaCampaignPage } from '../src/lib/yalda-campaign';

test('uses safe defaults when no saved page configuration exists', () => {
  assert.deepEqual(normalizeYaldaCampaignPage(null), DEFAULT_YALDA_CAMPAIGN_PAGE);
});

test('removes angle brackets and trims editable storefront text', () => {
  const page = normalizeYaldaCampaignPage({ eyebrow: '  <strong>شب یلدا</strong>  ', title: '  جشن انار  ' });
  assert.equal(page.eyebrow, 'strongشب یلدا/strong');
  assert.equal(page.title, 'جشن انار');
});

test('limits each editable field and falls back when a field is empty', () => {
  const page = normalizeYaldaCampaignPage({ title: 'ی'.repeat(160), description: '   ', ctaLabel: 'مشاهده'.repeat(30) });
  assert.equal(page.title.length, 110);
  assert.equal(page.description, DEFAULT_YALDA_CAMPAIGN_PAGE.description);
  assert.equal(page.ctaLabel.length, 48);
});

test('ignores malformed non-string values and unexpected input shapes', () => {
  const page = normalizeYaldaCampaignPage({ title: { html: '<script>alert(1)</script>' }, description: ['not', 'text'] });
  assert.equal(page.title, DEFAULT_YALDA_CAMPAIGN_PAGE.title);
  assert.equal(page.description, DEFAULT_YALDA_CAMPAIGN_PAGE.description);
  assert.deepEqual(normalizeYaldaCampaignPage(['invalid']), DEFAULT_YALDA_CAMPAIGN_PAGE);
});
