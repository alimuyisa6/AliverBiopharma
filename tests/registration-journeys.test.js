import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../supabase/migrations/20261231143000_configure_registration_journeys.sql', import.meta.url), 'utf8');
const resolver = await readFile(new URL('../lib/registration-journeys.js', import.meta.url), 'utf8');
const auth = await readFile(new URL('../lib/auth.js', import.meta.url), 'utf8');
const onboarding = await readFile(new URL('../lib/onboarding.js', import.meta.url), 'utf8');
const authPage = await readFile(new URL('../src/pages/Auth.jsx', import.meta.url), 'utf8');
const servicePage = await readFile(new URL('../src/features/onboarding/PlatformServiceSelection.jsx', import.meta.url), 'utf8');
const layout = await readFile(new URL('../src/components/Layout/Layout.jsx', import.meta.url), 'utf8');

test('registration journey configuration is stored and controlled by the database', () => {
  assert.match(migration, /create table if not exists public\.platform_registration_journeys/i);
  assert.match(migration, /journey_mode in \('learning', 'service'\)/i);
  assert.match(migration, /required_role = 'student'/i);
  assert.match(migration, /revoke all on public\.platform_registration_journeys from anon, authenticated/i);
  assert.match(migration, /grant select, insert, update, delete on public\.platform_registration_journeys to service_role/i);
  assert.match(migration, /where option_key = 'teach'/i);
  assert.match(migration, /add column if not exists profile_track text/i);
  assert.match(migration, /is_default boolean not null default false/i);
  assert.match(migration, /single_default_idx/i);
  assert.match(resolver, /\.from\('platform_registration_journeys'\)/);
  assert.match(resolver, /\.eq\('is_active', true\)/);
  assert.match(resolver, /\.from\(journey\.option_table\)/);
  assert.match(resolver, /query\.eq\('is_default', true\)/);
  assert.match(resolver, /option_title: option\.title/);
  assert.doesNotMatch(migration, /teacher_profile|journey_mode in \([^)]*teacher/i);
});

test('signup enforces account role, pathway and destination from active database configuration', () => {
  assert.match(auth, /getRegistrationJourney\(journey\)/);
  assert.match(auth, /const accountRole = registrationJourney\.required_role/);
  assert.match(auth, /role !== accountRole/);
  assert.match(auth, /registrationJourney\.account_pathway/);
  assert.match(auth, /registrationJourney\.destination/);
  assert.match(auth, /profile_track/);
  assert.doesNotMatch(auth, /const supportedJourneys = new Set/);
  assert.doesNotMatch(auth, /role === 'teacher' \? 'teach'/);
  assert.doesNotMatch(auth, /let nextPath =/);
});

test('registration context returns configured journey mode, role, copy and destination', () => {
  assert.match(onboarding, /getRegistrationJourney\(journey\)/);
  assert.match(onboarding, /configuration\.journey_mode/);
  assert.match(onboarding, /journey: configuration\.journey_key/);
  assert.doesNotMatch(onboarding, /default_role/);
  assert.match(onboarding, /configuration\.option_title/);
  assert.match(onboarding, /configuration\.option_description/);
  assert.match(onboarding, /configuration\.destination/);
  assert.doesNotMatch(onboarding, /teacher_profile/);
  assert.doesNotMatch(onboarding, /const contexts = \{/);
});

test('registration interface does not expose a separate teacher pathway', () => {
  assert.doesNotMatch(authPage, /isTeacherJourney|setRole\('teacher'\)/);
  assert.doesNotMatch(authPage, /default_role|setRole/);
  assert.doesNotMatch(authPage, /EMAIL_PATTERN|validateFullNameRules/);
  assert.match(authPage, /registrationContext\?\.option_title/);
  assert.match(authPage, /getPlatformRegistrationContext\(registrationContext\.journey\)/);
  assert.doesNotMatch(servicePage, /you can teach/i);
  assert.match(servicePage, /one-to-one tutoring/i);
  assert.match(layout, /!hideHeader && <Suspense fallback=\{null\}><AdminLauncher \/><\/Suspense>/);
});
