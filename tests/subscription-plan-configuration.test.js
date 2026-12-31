import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('subscription presentation fields and page copy are database-managed', async () => {
  const migration = await read('../supabase/migrations/20261231180000_subscription_plan_display_configuration.sql');
  assert.match(migration, /add column if not exists badge_label text/);
  assert.match(migration, /add column if not exists duration_label text/);
  assert.match(migration, /add column if not exists billing_months integer/);
  assert.match(migration, /create table if not exists public\.subscription_plan_page_content/);
  assert.match(migration, /alter table public\.subscription_plan_page_content enable row level security/);
  assert.match(migration, /revoke all on public\.subscription_plan_page_content from anon, authenticated/);
});

test('backend computes billing captions from database plan configuration', async () => {
  const backend = await read('../lib/subscriptions.js');
  assert.match(backend, /from\('subscription_plan_page_content'\)/);
  assert.match(backend, /function getPlanBillingCaption/);
  assert.match(backend, /plan\.billing_months/);
  assert.match(backend, /plan\.billing_caption_suffix/);
  assert.match(backend, /\.\.\.plan/);
  assert.match(backend, /getPlanBillingCaption/);
});

test('subscription frontend renders database-provided plan data without slug rules', async () => {
  const cards = await read('../src/features/home/PricingCards.jsx');
  const page = await read('../src/pages/SubscriptionPlans.jsx');
  assert.match(cards, /plan\.badge_label/);
  assert.match(cards, /plan\.billing_caption/);
  assert.match(cards, /plan\.duration_label/);
  assert.match(cards, /pageContent\.section_header/);
  assert.doesNotMatch(cards, /planBadges/);
  assert.doesNotMatch(cards, /matchesScope/);
  assert.doesNotMatch(cards, /annual-access/);
  assert.doesNotMatch(cards, /planFeatures/);
  assert.match(page, /pageContent\.page_header/);
  assert.match(page, /catalogue\.plans/);
  assert.doesNotMatch(page, /activeGroupName/);
});
