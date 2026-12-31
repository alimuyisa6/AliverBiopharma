import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('advertising workflow configuration is owned by protected database tables', async () => {
  const migration = await read('../supabase/migrations/20261231160000_advertising_workflow_configuration.sql');
  for (const table of [
    'ad_public_content',
    'ad_landing_audiences',
    'ad_workflow_steps',
    'ad_workflow_field_rules',
    'ad_payment_methods',
    'ad_workflow_settings',
  ]) {
    assert.match(migration, new RegExp(`create table if not exists public\\.${table}`));
    assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`));
    assert.match(migration, new RegExp(`revoke all on public\\.${table} from anon, authenticated`));
  }
});

test('advertising backend resolves workflow rules and payment options from the database', async () => {
  const backend = await read('../lib/ads.js');
  assert.match(backend, /from\('ad_workflow_steps'\)/);
  assert.match(backend, /from\('ad_public_content'\)/);
  assert.match(backend, /from\('ad_landing_audiences'\)/);
  assert.match(backend, /from\('ad_workflow_field_rules'\)/);
  assert.match(backend, /from\('ad_payment_methods'\)/);
  assert.match(backend, /from\('ad_campaign_categories'\)/);
  assert.match(backend, /fn_calculate_ad_price/);
  assert.doesNotMatch(backend, /ALLOWED_CAMPAIGN_CATEGORIES/);
  assert.doesNotMatch(backend, /ALLOWED_LEVELS/);
});

test('advertising frontend delegates step validation and price calculation to the backend', async () => {
  const createPage = await read('../src/pages/AdvertiseCreate.jsx');
  const paymentPage = await read('../src/pages/AdvertisePayment.jsx');
  const landingPage = await read('../src/pages/Advertise.jsx');
  assert.match(createPage, /validateAdCampaignStep/);
  assert.match(createPage, /getAdPriceQuote/);
  assert.match(createPage, /config\.workflow_steps/);
  assert.match(createPage, /config\.fields/);
  assert.match(createPage, /field\.input_type/);
  assert.match(createPage, /field\.option_source/);
  assert.match(createPage, /field\.option_source/);
  assert.match(createPage, /field\.visibility_rule/);
  assert.doesNotMatch(createPage, /STEP_TITLES/);
  assert.doesNotMatch(createPage, /About your organisation/);
  assert.doesNotMatch(createPage, /Choose your audience/);
  assert.doesNotMatch(createPage, /price_multiplier/);
  assert.doesNotMatch(createPage, /if\s*\(currentStep\s*===/);
  assert.doesNotMatch(createPage, /function getDefaultStartDate/);
  assert.match(paymentPage, /config\?\.payment_methods/);
  assert.doesNotMatch(paymentPage, /value="mtn_momo"/);
  assert.doesNotMatch(paymentPage, /function getPaymentState/);
  assert.match(landingPage, /content\.benefits/);
  assert.match(landingPage, /content\.audiences/);
  assert.match(landingPage, /content\.landing_copy/);
  assert.doesNotMatch(landingPage, /Reach Biology and Pharmacy learners/);
  assert.doesNotMatch(landingPage, /const BENEFITS/);
  assert.doesNotMatch(landingPage, /const PROGRAMMES/);
});
