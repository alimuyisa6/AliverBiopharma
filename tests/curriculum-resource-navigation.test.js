import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveCurriculumUnitIds } from '../lib/curriculum-tree.js';

const units = [
  { id: 'program-1', parent_id: null, node_type: 'program' },
  { id: 'course-1', parent_id: 'program-1', node_type: 'unit' },
  { id: 'sub-course-1', parent_id: 'course-1', node_type: 'sub_course_unit' },
  { id: 'theme-1', parent_id: 'sub-course-1', node_type: 'theme' },
  { id: 'lesson-1', parent_id: 'theme-1', node_type: 'lesson' },
  { id: 'lesson-2', parent_id: 'theme-1', node_type: 'lesson' },
  { id: 'topic-1', parent_id: null, node_type: 'topic' },
  { id: 'subtopic-1', parent_id: 'topic-1', node_type: 'subtopic' },
  { id: 'theme-2', parent_id: 'subtopic-1', node_type: 'theme' },
  { id: 'lesson-3', parent_id: 'theme-2', node_type: 'lesson' }
];

test('question bank resolves all resource nodes under Pharmacy course units', () => {
  assert.deepEqual(resolveCurriculumUnitIds(units, 'course-1').sort(), ['course-1', 'lesson-1', 'lesson-2', 'sub-course-1', 'theme-1']);
});

test('question bank resolves all resource nodes under Biology topics', () => {
  assert.deepEqual(resolveCurriculumUnitIds(units, 'topic-1').sort(), ['lesson-3', 'subtopic-1', 'theme-2', 'topic-1']);
});

test('question bank keeps a selected lesson scoped to itself', () => {
  assert.deepEqual(resolveCurriculumUnitIds(units, 'lesson-2'), ['lesson-2']);
});

test('question bank returns all active curriculum nodes when no node is selected', () => {
  assert.deepEqual(resolveCurriculumUnitIds(units).sort(), units.map((unit) => unit.id).sort());
});

test('question bank rejects a curriculum node outside the active group', () => {
  assert.equal(resolveCurriculumUnitIds(units, 'external-node'), null);
});
