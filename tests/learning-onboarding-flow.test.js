import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const profile = await readFile(new URL('../lib/profile.js', import.meta.url), 'utf8');
const countryScope = await readFile(new URL('../lib/curriculum-country.js', import.meta.url), 'utf8');
const onboarding = await readFile(new URL('../lib/onboarding.js', import.meta.url), 'utf8');
const setup = await readFile(new URL('../src/features/learning/LearningSetup.jsx', import.meta.url), 'utf8');
const cards = await readFile(new URL('../src/features/home/LernwickHomeSections.jsx', import.meta.url), 'utf8');
const auth = await readFile(new URL('../src/pages/Auth.jsx', import.meta.url), 'utf8');
const authContext = await readFile(new URL('../src/contexts/AuthContext.jsx', import.meta.url), 'utf8');
const layout = await readFile(new URL('../src/components/Layout/Layout.jsx', import.meta.url), 'utf8');
const home = await readFile(new URL('../src/features/home/HomeView.jsx', import.meta.url), 'utf8');
const dashboard = await readFile(new URL('../src/pages/Dashboard.jsx', import.meta.url), 'utf8');
const classSwitcher = await readFile(new URL('../src/components/ClassSwitcher/ClassSwitcher.jsx', import.meta.url), 'utf8');
const assignmentGuard = await readFile(new URL('../supabase/migrations/20261231090849_validate_country_scoped_learning_assignments.sql', import.meta.url), 'utf8');
const selfServiceAssignment = await readFile(new URL('../supabase/migrations/20270101054023_enable_self_service_learning_programme_changes.sql', import.meta.url), 'utf8');
const defaultCurriculumGroup = await readFile(new URL('../supabase/migrations/20270101061500_add_default_curriculum_group_configuration.sql', import.meta.url), 'utf8');

test('learning programme changes are validated against the selected country on the server', () => {
  assert.match(profile, /curriculum_catalogs/);
  assert.match(profile, /curriculum_catalog_groups/);
  assert.match(profile, /active_curriculum_catalog_id/);
  assert.match(countryScope, /active_curriculum_catalog_id/);
  assert.match(countryScope, /learning:country-scope:v2/);
  assert.match(countryScope, /curriculum_groups\.level_id/);
  assert.match(profile, /invalidateLearningCountryScope\(data\.user_id\)/);
  assert.match(profile, /active_study_unit_id: null/);
  assert.match(profile, /group\.level_id !== profile\.active_level_id/);
  assert.match(profile, /level_approval_status !== 'approved'/);
  assert.match(onboarding, /one unambiguous active curriculum version for your country/i);
  assert.match(selfServiceAssignment, /from public\.level_ui_config/i);
  assert.doesNotMatch(onboarding, /TRACK_BY_LEVEL_ID/);
  assert.doesNotMatch(profile, /levelByTrack|trackByLevelId/);
  assert.doesNotMatch(onboarding, /country\.code ===|level\.id === 'O Level'/);
});

test('database assignment guard validates country, level, group and study-unit relationships', () => {
  assert.match(assignmentGuard, /catalog\.country_code = new\.learning_country_code/i);
  assert.match(assignmentGuard, /catalog_group\.curriculum_group_id = new\.active_group_id/i);
  assert.match(assignmentGuard, /new\.active_curriculum_catalog_id/i);
  assert.match(assignmentGuard, /requested_catalog_id/);
  assert.match(assignmentGuard, /target_unit_group is distinct from new\.active_group_id/i);
  assert.match(assignmentGuard, /new\.active_level_id is distinct from old\.active_level_id/i);
  assert.match(assignmentGuard, /from public\.level_ui_config/i);
  assert.match(assignmentGuard, /catalog\.status = 'active'/i);
  assert.match(assignmentGuard, /learning_setup_completed is distinct from old\.learning_setup_completed/i);
  assert.match(assignmentGuard, /create or replace function public\.review_level_change_request/i);
  assert.match(assignmentGuard, /catalog_group\.curriculum_group_id = group_row\.id/i);
  assert.match(assignmentGuard, /only learner accounts can hold a learning curriculum assignment/i);
  assert.match(assignmentGuard, /a study unit is required to complete learning setup/i);
  assert.match(assignmentGuard, /new\.learning_setup_completed is distinct from old\.learning_setup_completed/i);
  assert.match(assignmentGuard, /if request_role <> 'service_role'[\s\S]*?end if;\s*curriculum_context_changed :=/i);
});

test('homepage learning cards and authentication preserve the selected level', () => {
  assert.match(onboarding, /learning_entry_options/);
  assert.match(cards, /getRequest\('onboarding', 'learning_entry_options'\)/);
  assert.match(cards, /level_id=\$\{encodeURIComponent\(levelId\)\}/);
  assert.match(onboarding, /level_id=\$\{encodeURIComponent\(selectedLevel\.id\)\}/);
  assert.match(auth, /level_id: onboardingParams\.get\('level_id'\)/);
  assert.match(setup, /requestedLevelId/);
  assert.match(setup, /if \(!result\?\.levels\?\.some\(\(level\) => level\.id === levelId\)\)/);
  assert.match(authContext, /!new URLSearchParams\(location\.search\)\.has\('level_id'\)/);
  assert.doesNotMatch(layout, /ClassSwitcher/);
  assert.doesNotMatch(home, /ClassSwitcher/);
  assert.match(dashboard, /ClassSwitcher/);
  assert.match(classSwitcher, /learning\/setup\?level_id=/);
  assert.match(classSwitcher, /group\.level_id === level\?\.id/);
  assert.doesNotMatch(home, /isPharmacy|isALevel|activeLevelName.*pharmacy|activeGroupName.*pharmacy|Biology topic|Course Units/);
  assert.doesNotMatch(cards, /isPharmacy|isALevel|Form 5|Form 6|O-Level/);
  assert.doesNotMatch(cards, /activeLevelName|activeGroupName/);
});

test('existing learners automatically restore unambiguous curriculum selections from saved profile data', () => {
  assert.match(onboarding, /active_level_id, active_group_id, active_study_unit_id, class_name, track/);
  assert.match(onboarding, /legacyLevelId/);
  assert.match(onboarding, /config\.level/);
  assert.match(onboarding, /legacyLevelId === level_id/);
  assert.match(onboarding, /profile\.class_name/);
  assert.match(onboarding, /levelGroups\.length === 1/);
  assert.match(onboarding, /auto_selected_group_id/);
  assert.match(onboarding, /auto_selected_study_id/);
  assert.match(setup, /result\.auto_selected_group_id/);
  assert.match(setup, /result\.auto_selected_study_id/);
  assert.match(setup, /result\.studies\?\.some\(\(study\) => study\.id === current\)/);
});

test('stale legacy groups cannot cross into a different selected learning programme', () => {
  assert.match(setup, /group\.id === groupId && group\.level_id === levelId/);
  assert.match(setup, /\[levelId, groupId, countryCode, catalogue\.groups\]/);
  assert.match(setup, /setGroupId\(''\)/);
  assert.match(onboarding, /const groups = visibleGroups\.filter\(\(group\) => group\.level_id === level\.id\)/);
  assert.match(onboarding, /if \(!selectedGroup\) throw new SecurityError\('Learning group is not available for the selected country'/);
});

test('learning setup completion and resource selection remain server-submitted', () => {
  assert.match(setup, /apiCall\('onboarding', 'select_learning_path'/);
  assert.match(onboarding, /getCountryCatalogAssignments\(profileCountry\.code\)/);
  assert.match(onboarding, /p_catalog_id: selectedCatalogId/);
  assert.match(onboarding, /invalidateLearningCountryScope\(ctx\.userId\)/);
  assert.match(onboarding, /entry\.catalog_id === profile\.active_curriculum_catalog_id/);
  assert.match(setup, /catalog_id: selectedGroup\?\.catalog_id/);
  assert.match(onboarding, /p_study_unit_id: study\.id/);
});

test('learners can change programmes through the validated self-service assignment workflow', () => {
  assert.doesNotMatch(onboarding, /Changing your approved learning programme requires an administrator-reviewed curriculum change request/);
  assert.doesNotMatch(onboarding, /Your curriculum selection requires administrator review before it can be changed/);
  assert.match(onboarding, /apply_self_service_learning_assignment/);
  assert.match(selfServiceAssignment, /request\.jwt\.claim\.role/);
  assert.match(selfServiceAssignment, /and service_key = 'learn'/);
  assert.match(selfServiceAssignment, /catalog\.country_code = country_code/);
  assert.match(selfServiceAssignment, /catalog\.status = 'active'/);
  assert.match(selfServiceAssignment, /catalog_group\.curriculum_group_id = p_group_id/);
  assert.match(selfServiceAssignment, /p_study_unit_id is not null/);
  assert.match(selfServiceAssignment, /active_level_id = p_level_id/);
  assert.match(selfServiceAssignment, /active_curriculum_catalog_id = p_catalog_id/);
  assert.match(selfServiceAssignment, /status = 'cancelled'/);
  assert.match(selfServiceAssignment, /revoke all on function public\.apply_self_service_learning_assignment/i);
  assert.match(selfServiceAssignment, /to service_role/i);
});

test('public learning cards are limited to active catalogue groups', () => {
  assert.match(onboarding, /\.from\('curriculum_catalogs'\)/);
  assert.match(onboarding, /\.eq\('status', 'active'\)/);
  assert.match(onboarding, /const groupIds = \[\.\.\.new Set/);
  assert.match(onboarding, /visibleLevelIds\.has\(level\.id\)/);
  assert.match(onboarding, /configuredLevelIds\.has\(level\.id\)/);
});
