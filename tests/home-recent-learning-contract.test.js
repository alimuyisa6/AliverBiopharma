import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const interactions = readFileSync(new URL('../lib/interactions.js', import.meta.url), 'utf8');
const home = readFileSync(new URL('../src/pages/Home.jsx', import.meta.url), 'utf8');
const recentViews = interactions.slice(
  interactions.indexOf('async function getRecentViews(req, res, ctx) {'),
  interactions.indexOf('\nasync function getReactions', interactions.indexOf('async function getRecentViews(req, res, ctx) {'))
);

test('recent learning response is complete for the Home view', () => {
  assert.match(recentViews, /id: note\.id/);
  assert.match(recentViews, /type: 'note'/);
  assert.match(recentViews, /progress_percent: progressPercent/);
  assert.match(recentViews, /route: `\/notes\/read\?id=/);
  assert.match(recentViews, /cta_label: 'Continue reading'/);
  assert.match(recentViews, /progress_label:/);
});

test('recent learning progress is private and restricted to active curriculum notes', () => {
  assert.match(recentViews, /getUserCurriculumScope\(ctx\.userId\)/);
  assert.match(recentViews, /unitIds\.has\(note\.unit_id\)/);
  assert.match(recentViews, /\.eq\('user_id', ctx\.userId\)/);
  assert.match(recentViews, /\.in\('note_id', noteIds\)/);
});

test('Home consumes the backend recent-learning contract without a duplicate mapper', () => {
  assert.doesNotMatch(home, /function mapContinueLearning/);
  assert.match(home, /setContinueLearning\(Array\.isArray\(recentViews\) \? recentViews : \[\]\)/);
});
