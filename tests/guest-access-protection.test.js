import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const authContext = readFileSync(new URL('../src/contexts/AuthContext.jsx', import.meta.url), 'utf8');
const resourcesView = readFileSync(new URL('../src/features/resources/ResourcesView.jsx', import.meta.url), 'utf8');
const resourcesBackend = readFileSync(new URL('../lib/resources.js', import.meta.url), 'utf8');
const resourceConfiguration = readFileSync(new URL('../supabase/migrations/20261231170000_resource_catalogue_configuration.sql', import.meta.url), 'utf8');
const authPage = readFileSync(new URL('../src/pages/Auth.jsx', import.meta.url), 'utf8');
const curriculumNavigation = readFileSync(new URL('../lib/curriculum-navigation.js', import.meta.url), 'utf8');
const guestPreviews = readFileSync(new URL('../lib/guest-previews.js', import.meta.url), 'utf8');
const apiServer = readFileSync(new URL('../api/server.js', import.meta.url), 'utf8');
const guestPreviewPage = readFileSync(new URL('../src/pages/GuestResourcePreview.jsx', import.meta.url), 'utf8');

test('guest access screen does not render protected route children', () => {
  const protectedRoute = authContext.slice(authContext.indexOf('export function ProtectedRoute'));
  const guestStart = protectedRoute.indexOf('if (!user) {');
  const guestEnd = protectedRoute.indexOf('\n  }\n\n  return children;', guestStart);
  const guestBranch = guestStart >= 0 && guestEnd > guestStart
    ? protectedRoute.slice(guestStart, guestEnd)
    : '';

  assert.ok(guestBranch);
  assert.doesNotMatch(guestBranch, /\{children\}/);
  assert.match(guestBranch, /state=\{\{ from: returnTo \}\}/);
});

test('authentication returns visitors to the selected resource after sign-in or registration', () => {
  assert.match(authPage, /location\.state\.from\.hash \|\| ''/);
  assert.match(authPage, /state: location\.state/);
});

test('guest resource catalogue destinations and copy are resolved by the backend', () => {
  assert.match(resourcesView, /resource\.browse_route/);
  assert.doesNotMatch(resourcesView, /\/resources\/preview\//);
  assert.match(resourcesBackend, /browse_route: authenticated \? resource\.route : resource\.guest_route/);
  assert.match(resourceConfiguration, /What would you like to work on\?/);
  assert.match(resourceConfiguration, /learning tools to explore/);
});

test('curriculum node endpoints require authentication and active curriculum scope', () => {
  const nodeHandler = curriculumNavigation.match(/async function getNode\(req, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];
  const pathHandler = curriculumNavigation.match(/async function getNodeByPath\(req, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];

  assert.ok(nodeHandler);
  assert.ok(pathHandler);
  assert.match(nodeHandler, /requireAuth\(ctx\)/);
  assert.match(nodeHandler, /assertCurriculumGroupAccess\(unit\.group_id, ctx\)/);
  assert.match(pathHandler, /requireAuth\(ctx\)/);
  assert.match(pathHandler, /assertCurriculumGroupAccess\(group_id, ctx\)/);
});

test('curriculum tree requests preserve country authorization context', () => {
  assert.match(curriculumNavigation, /case 'tree':\s*return getTree\(req, res, ctx\)/);
  assert.match(curriculumNavigation, /async function getTree\(req, res, ctx\)/);
  const treeHandler = curriculumNavigation.match(/async function getTree\(req, res, ctx\)\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.ok(treeHandler);
  assert.match(treeHandler, /assertCurriculumGroupAccess\(group_id, ctx\)/);
});


test('guest previews are served from a curated allowlist and do not query protected content tables', () => {
  assert.match(apiServer, /'guest-previews': \(\) => import\('\.\.\/lib\/guest-previews\.js'\)/);
  assert.match(guestPreviews, /const PREVIEWS =/);
  assert.match(guestPreviews, /if \(req\.method !== 'GET' \|\| path !== 'list'\)/);
  assert.doesNotMatch(guestPreviews, /correct_option|answer_key|explanation\s*:|service_role|from\(['\"](notes|quiz_questions|past_papers)['\"]\)/i);
  assert.match(guestPreviewPage, /getRequest\('guest-previews', 'list'/);
  assert.match(guestPreviewPage, /Create account/);
});
