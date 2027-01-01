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
  assert.match(onboarding, /getRegistrationJourney\\(journey\\)/);
  assert.match(onboarding, /configuration\\.journey_mode/);
  assert.match(onboarding, /configuration\\.destination/);
  assert.match(onboarding, /level_id=\\$\\{encodeURIComponent\\(selectedLevel\\.id\\)\\}/);
  assert.doesNotMatch(onboarding.slice(onboarding.indexOf("if (journey === 'learn')"), onboarding.indexOf('const contexts')), /Select your learning country/);
  assert.match(authPage, /const isLearningJourney = registrationContext\\?\\.mode === 'learning'/);
  assert.match(auth, /if \\(!isIndependentServiceJourney && !isLearningJourney\\)/);
  assert.match(auth, /const nextPath = registrationJourney\\.destination/);
  assert.match(auth, /onboarding_completed: true/);
  assert.match(authPage, /registrationContext\\?\\.option_title/);
  assert.match(authPage, /postSignupContext\\.destination/);
});

test('country and curriculum selection are handled after sign-in in the protected learning setup', () => {
  assert.match(app, /path="\\/learning\\/setup" element=\\{<ProtectedRoute><LearningSetup \\/><\\/ProtectedRoute>\\}/);
  assert.match(app, /function PlatformOnboardingEntry\\(\\)/);
  assert.match(app, /<Route path="\\/onboarding" element=\\{<PlatformOnboardingEntry \\/>\\} \\/>/);
  assert.match(onboarding, /getCountryCatalogAssignments\\(country\\.code\\)/);
  assert.match(onboarding, /visibleGroups\\.filter\\(\\(group\\) => group\\.level_id === level\\.id\\)/);
  assert.doesNotMatch(onboarding, /country\\.code ===/);
  assert.match(onboarding, /default_group_id/);
  assert.doesNotMatch(learningSetup, /default_group_id/);
  assert.match(app, /function LearningSetupEntryRedirect/);
  assert.match(app, /user\\.profile\\?\\.learning_setup_required/);
  assert.match(app, /: '\\/dashboard'/);
  assert.match(context, /location\\.pathname === '\\/learning\\/setup'[\\s\\S]*learning_setup_required === false[\\s\\s]*Navigate to="\\/dashboard"/);
  assert.match(learningSetup, /learning-country/);
  assert.doesNotMatch(learningSetup, /isAuthenticated/);
  assert.match(learningSetup, /select_learning_country/);
  assert.match(learningSetup, /select_learning_path/);
  assert.match(onboarding, /requireAuth\\(ctx\\)/);
});

test('legacy learner selections are restored from profile data and database configuration', () => {
  assert.match(onboarding, /active_level_id, active_group_id, active_study_unit_id, class_name, track/);
  assert.match(onboarding, /legacyLevelId/);
  assert.match(onboarding, /config\\.level/);
  assert.match(onboarding, /default_group_id/);
  assert.match(onboarding, /auto_selected_group_id/);
  assert.match(onboarding, /auto_selected_study_id/);
  assert.match(learningSetup, /auto_selected_group_id/);
  assert.match(learningSetup, /auto_selected_study_id/);
});
