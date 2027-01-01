import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const onboarding = await readFile(new URL('../lib/onboarding.js', import.meta.url), 'utf8');
const countryHandler = onboarding.match(/async function selectLearningCountry\(body, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];
const pathHandler = onboarding.match(/async function selectLearningPath\(body, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];

test('legacy student accounts can restore learning membership when selecting a country', () => {
  assert.ok(countryHandler);
  assert.match(countryHandler, /existingProfile\.role !== 'student'/);
  assert.match(countryHandler, /\[null, '', 'learn'\]\.includes\(existingProfile\.account_pathway\)/);
  assert.match(countryHandler, /\.from\('user_service_memberships'\)[\s\S]*?\.upsert\([\s\S]*?service_key: 'learn'[\s\S]*?membership_status: 'active'[\s\S]*?\{ onConflict: 'user_id,service_key' \}/);
});

test('missing profiles and non-student profiles are rejected before membership activation', () => {
  assert.ok(countryHandler);
  const guard = countryHandler.indexOf("if (!existingProfile || existingProfile.role !== 'student'");
  const activation = countryHandler.indexOf(".from('user_service_memberships')");
  assert.ok(guard >= 0 && activation > guard);
  assert.match(countryHandler, /existingProfile\.account_pathway/);
});

test('accounts explicitly assigned to another service pathway cannot activate learning through country selection', () => {
  assert.ok(countryHandler);
  assert.match(countryHandler, /\[null, '', 'learn'\]\.includes\(existingProfile\.account_pathway\)/);
});

test('learning programme assignment still requires an active learning membership', () => {
  assert.ok(pathHandler);
  assert.match(pathHandler, /hasActiveServiceMembership\(ctx\.userId, 'learn'\)/);
});
