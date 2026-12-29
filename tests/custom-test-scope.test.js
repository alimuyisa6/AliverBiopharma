import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const handler = await readFile(new URL('../lib/quiz.js', import.meta.url), 'utf8');
const weakAreas = await readFile(new URL('../lib/weakAreas.js', import.meta.url), 'utf8');
const recall = await readFile(new URL('../lib/recall.js', import.meta.url), 'utf8');
const gateman = await readFile(new URL('../lib/gateman.js', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261128031438_fix_custom_test_attempt_rpc_scope.sql', import.meta.url), 'utf8');
const integrity = await readFile(new URL('../lib/quiz/integrity.js', import.meta.url), 'utf8');
const review = await readFile(new URL('../lib/quiz/review.js', import.meta.url), 'utf8');
const session = await readFile(new URL('../lib/quiz/session.js', import.meta.url), 'utf8');
const classroom = await readFile(new URL('../lib/classroom.js', import.meta.url), 'utf8');
const engagement = await readFile(new URL('../lib/engagement.js', import.meta.url), 'utf8');
const interactions = await readFile(new URL('../lib/interactions.js', import.meta.url), 'utf8');
const premium = await readFile(new URL('../lib/premium.js', import.meta.url), 'utf8');
const authorization = await readFile(new URL('../lib/authorization.js', import.meta.url), 'utf8');
const curriculumNavigation = await readFile(new URL('../lib/curriculum-navigation.js', import.meta.url), 'utf8');
const customTestScope = /^custom_test:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test('custom test activity scopes accept UUID-backed run identifiers only', () => {
  assert.match('custom_test:123e4567-e89b-42d3-a456-426614174000', customTestScope);
  assert.doesNotMatch('custom_test:not-a-uuid', customTestScope);
  assert.doesNotMatch('custom_test:123e4567-e89b-42d3-a456-426614174000:extra', customTestScope);
});

test('attempt RPC accepts valid custom-test scopes while preserving service-only execution', () => {
  assert.match(migration, /p_activity_scope !~ '\^custom_test:/);
  assert.match(migration, /revoke all on function public\.atomic_create_quiz_attempt_with_context/);
  assert.match(migration, /grant execute on function public\.atomic_create_quiz_attempt_with_context[\s\S]*to service_role/);
});

test('custom test session and attempt contexts must target lesson nodes', () => {
  assert.match(migration, /custom_test scope requires a lesson node/);
  assert.match(migration, /activity_scope like 'custom_test:%'/);
});

test('quiz handler preserves authentication and authorization status codes', () => {
  assert.match(handler, /err instanceof SecurityError \|\| Number\.isInteger\(err\.statusCode\)/);
});

test('API handlers preserve authentication and authorization status codes', () => {
  assert.match(handler, /err instanceof SecurityError \|\| Number\.isInteger\(err\.statusCode\)/);
  assert.match(weakAreas, /err instanceof SecurityError \|\| Number\.isInteger\(err\.statusCode\)/);
  assert.match(recall, /err instanceof SecurityError \|\| Number\.isInteger\(err\.statusCode\)/);
});

test('expected authorization denials do not use error-level logging', () => {
  assert.match(gateman, /err\.statusCode === 401 \|\| err\.statusCode === 403 \? console\.info/);
  assert.match(handler, /err\.statusCode === 401 \|\| err\.statusCode === 403 \? console\.info/);
});


test('quiz integrity events remain inside the learner country curriculum', () => {
  assert.match(integrity, /getLearningCountryGroupIds/);
  assert.match(integrity, /allowedGroupIds\.includes\(scope\.active_group_id\)/);
  assert.match(integrity, /This quiz is outside your selected learning country/);
});

test('essay review queue and grading remain restricted to current country-approved units', () => {
  assert.match(review, /getLearningCountryGroupIds/);
  assert.match(review, /assignedUnits/);
  assert.match(review, /scope\.unitIds\.includes\(attempt\.unit_id\)/);
});


test('broad reviewer content access remains limited to active units in the selected country', () => {
  const content = readFile(new URL('../lib/content.js', import.meta.url), 'utf8');
  return content.then((source) => {
    assert.match(source, /scope\.showAll \? allowedGroupIds : \[scope\.active_group_id\]/);
    assert.match(source, /if \(!unitId \|\| !allowedUnitIds\.includes\(unitId\)\)/);
  });
});

test('reviewer unit scopes exclude inactive curriculum units', () => {
  assert.match(review, /\.eq\('is_active', true\)/);
});


test('broad quiz-session restoration validates the saved learning-country group', () => {
  const statusHandler = session.match(/export async function getSessionStatus\(req, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.ok(statusHandler);
  assert.match(statusHandler, /assertLearningCountryGroupAccess\(ctx\.userId, scope\.active_group_id\)/);
});

test('classroom live feed validates the selected learning-country group', () => {
  const feedHandler = classroom.match(/async function getLiveFeed\(req, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.ok(feedHandler);
  assert.match(feedHandler, /getLearningCountryGroupIds\(ctx\.userId\)/);
  assert.match(feedHandler, /allowedGroupIds\.includes\(scope\.active_group_id\)/);
});


test('engagement authorization fails closed for missing curriculum mappings', () => {
  assert.match(engagement, /if \(error\) throw new SecurityError\('Unable to verify content curriculum access\.'/);
  assert.match(engagement, /if \(!unitId\) throw new SecurityError\('Content is not mapped to an active curriculum unit\.'/);
  assert.match(engagement, /contentType === 'curriculum_group'[\s\S]*?assertLearningCountryGroupAccess\(ctx\.userId, contentId\)/);
  assert.match(engagement, /if \(allowedUnitsError\) throw new SecurityError/);
});


test('classroom discovery requires authenticated country context', () => {
  const listHandler = classroom.match(/async function listClassrooms\(req, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];
  const feedHandler = classroom.match(/async function getLiveFeed\(req, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.ok(listHandler);
  assert.ok(feedHandler);
  assert.match(listHandler, /requireAuth\(ctx\)/);
  assert.match(feedHandler, /requireAuth\(ctx\)/);
});


test('classroom curriculum levels and topics are limited to active country catalogue groups', () => {
  const levelsHandler = classroom.match(/async function getLevels\(req, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];
  const topicsHandler = classroom.match(/async function getTopics\(req, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.ok(levelsHandler);
  assert.ok(topicsHandler);
  assert.match(levelsHandler, /requireAuth\(ctx\)/);
  assert.match(levelsHandler, /\.in\('id', allowedGroupIds\)/);
  assert.match(topicsHandler, /requireAuth\(ctx\)/);
  assert.match(topicsHandler, /allowedGroupIds\.includes\(group_id\)/);
  assert.match(topicsHandler, /\.in\('id', allowedGroupIds\)/);
});


test('curriculum interaction reads require authorization for guests and signed-in users', () => {
  const reactionsHandler = interactions.match(/async function getReactions\(req, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];
  const commentsHandler = interactions.match(/async function getComments\(req, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.ok(reactionsHandler);
  assert.ok(commentsHandler);
  assert.match(reactionsHandler, /await assertCurriculumInteractionAccess\(ctx, content_type, content_id\)/);
  assert.match(commentsHandler, /await assertCurriculumInteractionAccess\(ctx, content_type, content_id\)/);
  assert.doesNotMatch(reactionsHandler, /if \(ctx\.authenticated\)/);
  assert.doesNotMatch(commentsHandler, /if \(ctx\.authenticated\)/);
});

test('tutors can only create classrooms for groups mapped to their selected learning country', () => {
  const createHandler = classroom.match(/async function createRoom\(body, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.ok(createHandler);
  assert.match(createHandler, /getLearningCountryGroupIds\(ctx\.userId\)/);
  assert.match(createHandler, /allowedGroupIds\.includes\(group\.id\)/);
  assert.match(createHandler, /!isFullyAuthorizedAdmin\(ctx\)/);
});

test('classroom messages and participant reads enforce authenticated country scope', () => {
  const messagesRoute = classroom.match(/case 'messages':[\s\S]*?break;/)?.[0] || classroom.match(/case 'messages':[\s\S]*?case 'participants'/)?.[0];
  const participantsRoute = classroom.match(/case 'participants':[\s\S]*?case 'whiteboard_config'/)?.[0];
  assert.ok(messagesRoute);
  assert.ok(participantsRoute);
  assert.match(messagesRoute, /requireAuth\(ctx\)/);
  assert.match(messagesRoute, /getMessages\(req, res, ctx\)/);
  assert.match(participantsRoute, /requireAuth\(ctx\)/);
  assert.match(participantsRoute, /getParticipants\(req, res, ctx\)/);
  assert.match(classroom, /async function getMessages\(req, res, ctx\)[\s\S]*?assertRoomInLearnerScope\(room, ctx\)/);
  assert.match(classroom, /async function getParticipants\(req, res, ctx\)[\s\S]*?assertRoomInLearnerScope\(room, ctx\)/);
});

test('classroom participant mutations and tutor whiteboard access revalidate country scope', () => {
  for (const name of ['sendMessage', 'raiseHand', 'toggleMute', 'shareResource']) {
    const handler = classroom.match(new RegExp('async function ' + name + '\\([^]*?\\n\\}'))?.[0];
    assert.ok(handler, name);
    assert.match(handler, /assertRoomInLearnerScope\(room, ctx\)/, name);
  }
  const whiteboard = classroom.match(/async function getWhiteboardParticipant\(roomId, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.ok(whiteboard);
  assert.match(whiteboard, /if \(!isFullyAuthorizedAdmin\(ctx\)\) await assertRoomInLearnerScope\(room, ctx\)/);
});

test('classroom room details and tutor room lists are limited to authenticated country scope', () => {
  const roomRoute = classroom.match(/case 'room':[\s\S]*?case 'messages'/)?.[0];
  assert.ok(roomRoute);
  assert.match(roomRoute, /requireAuth\(ctx\)/);
  const tutorRooms = classroom.match(/async function getTutorRooms\(req, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.ok(tutorRooms);
  assert.match(tutorRooms, /getLearnerAllowedUnitIds\(ctx\)/);
  assert.match(tutorRooms, /\.in\('unit_id', allowedUnitIds\)/);
});

test('premium content without a curriculum group mapping is denied', () => {
  const scopeGuard = premium.match(/async function ensureContentInUserScope\(ctx, contentType, contentId\)\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.ok(scopeGuard);
  assert.match(scopeGuard, /if \(!contentGroupId\)\s*\{\s*throw new SecurityError/);
  assert.doesNotMatch(scopeGuard, /if \(!contentGroupId\) return/);
});

test('dynamic content action authorization validates the saved learning country', () => {
  const resolver = authorization.match(/export async function resolveActionAccess\(ctx, \{([\s\S]*?)\n\}/)?.[1];
  assert.ok(resolver);
  assert.match(authorization, /await assertLearningCountryGroupAccess\(ctx\.userId, scope\.active_group_id\)/);
});

test('related curriculum resources validate the unit group against the selected country', () => {
  const handler = curriculumNavigation.match(/async function getRelatedResources\(req, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.ok(handler);
  assert.match(handler, /assertLearningCountryGroupAccess\(ctx\.userId, unit\.group_id\)/);
});
