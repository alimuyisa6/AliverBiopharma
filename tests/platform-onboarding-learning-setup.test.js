import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const onboarding = await readFile(new URL('../lib/onboarding.js', import.meta.url), 'utf8');
const auth = await readFile(new URL('../lib/auth.js', import.meta.url), 'utf8');
const authPage = await readFile(new URL('../src/pages/Auth.jsx', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
const learningSetup = await readFile(new URL('../src/features/learning/LearningSetup.jsx', import.meta.url), 'utf8');
const context = await readFile(new URL('../src/contexts/AuthContext.jsx', import.meta.url), 'utf8');

test('learner registration does not require curriculum or country selection during onboarding', () => {
  assert.match(onboarding, /journey === 'learn'[\s\S]*?mode: 'learning'[\s\S]*?destination/);
  assert.doesNotMatch(onboarding.slice(onboarding.indexOf("if (journey === 'learn')"), onboarding.indexOf('const contexts')), /Select your learning country/);
  assert.match(auth, /const isLearningJourney = journey === 'learn'/);
  assert.match(auth, /if \(!isIndependentServiceJourney && !isLearningJourney\)/);
  assert.match(auth, /nextPath = '\/learning\/setup'/);
  assert.match(auth, /onboarding_completed: true/);
  assert.match(authPage, /Create your learner account/);
  assert.match(authPage, /result\.next_path \|\| '\/learning\/setup'/);
});

test('country and curriculum selection are handled after sign-in in the protected learning setup', () => {
  assert.match(app, /path="\/learning\/setup" element=\{<ProtectedRoute><LearningSetup \/><\/ProtectedRoute>\}/);
  assert.match(app, /function PlatformOnboardingEntry\(\)/);
  assert.match(app, /<Route path="\/onboarding" element=\{<PlatformOnboardingEntry \/>\} \/>/);
  assert.match(onboarding, /getCountryCatalogAssignments\(country\.code\)/);
  assert.match(onboarding, /visibleGroups\.filter\(\(group\) => group\.level_id === level\.id\)/);
  assert.doesNotMatch(onboarding, /country\.code ===|default_group_id/);
  assert.doesNotMatch(learningSetup, /default_group_id/);
  assert.match(app, /function LearningSetupEntryRedirect/);
  assert.match(app, /user\.profile\?\.learning_setup_required/);
  assert.match(app, /: '\/dashboard'/);
  assert.match(context, /location\.pathname === '\/learning\/setup'[\s\S]*learning_setup_required === false[\s\S]*Navigate to="\/dashboard"/);
  assert.match(learningSetup, /learning-country/);
  assert.doesNotMatch(learningSetup, /isAuthenticated/);
  assert.match(learningSetup, /select_learning_country/);
  assert.match(learningSetup, /select_learning_path/);
  assert.match(onboarding, /requireAuth\(ctx\)/);
});
