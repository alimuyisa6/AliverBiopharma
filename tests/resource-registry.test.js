import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RESOURCE_CATEGORIES,
  RESOURCE_REGISTRY,
  filterResourceRegistry,
  getAvailableResourceTypes,
  getResourceCount,
  getResourceCountLabel
} from '../src/features/resources/resourceRegistry.js';

test('resource registry defines unique resource keys and complete destinations', () => {
  const keys = RESOURCE_REGISTRY.map((resource) => resource.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(RESOURCE_REGISTRY.every((resource) => resource.route.startsWith('/resources/')));
  assert.ok(RESOURCE_REGISTRY.every((resource) => resource.countKey && resource.countLabels.length === 2));
  assert.deepEqual(RESOURCE_REGISTRY.map((resource) => resource.route), RESOURCE_REGISTRY.map((resource) => '/resources/' + resource.key));
});

test('resource registry categories cover every registered resource', () => {
  const categories = new Set(RESOURCE_CATEGORIES.map((category) => category.key));
  assert.ok(RESOURCE_REGISTRY.every((resource) => categories.has(resource.category)));
});

test('resource filtering applies category and case-insensitive text search', () => {
  assert.deepEqual(
    filterResourceRegistry({ category: 'learn', query: 'PDF' }).map((resource) => resource.key),
    ['pdfs']
  );
  assert.deepEqual(
    filterResourceRegistry({ query: 'custom test' }).map((resource) => resource.key),
    ['question_bank']
  );
});

test('resource availability and singular/plural labels use registry metadata', () => {
  const counts = { notes: 1, flashcards: 4, pdf_resources: 0 };
  const notes = RESOURCE_REGISTRY.find((resource) => resource.key === 'notes');
  const flashcards = RESOURCE_REGISTRY.find((resource) => resource.key === 'flashcards');
  assert.equal(getResourceCount(notes, counts), 1);
  assert.equal(getResourceCountLabel(notes, 1), 'note');
  assert.equal(getResourceCountLabel(flashcards, 4), 'decks');
  assert.deepEqual(getAvailableResourceTypes(counts).map((resource) => resource.key), ['notes', 'flashcards']);
});

test('every resource maps to a dedicated page component and supported feature gate', () => {
  const componentKeys = new Set(['notes', 'flashcards', 'pdfs', 'questionBank', 'quiz', 'pastPapers', 'recall']);
  const featureKeys = new Set(['flashcards', 'quizzes', 'past_papers', 'recall']);

  assert.ok(RESOURCE_REGISTRY.every((resource) => componentKeys.has(resource.componentKey)));
  assert.ok(RESOURCE_REGISTRY.every((resource) => !resource.feature || featureKeys.has(resource.feature)));
  assert.equal(new Set(RESOURCE_REGISTRY.map((resource) => resource.componentKey)).size, RESOURCE_REGISTRY.length);
});
