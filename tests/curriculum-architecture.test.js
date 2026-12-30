import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../supabase/migrations/20261230140000_expand_country_curriculum_architecture.sql', import.meta.url), 'utf8');
const architecture = await readFile(new URL('../docs/curriculum/country-specific-curriculum-architecture.md', import.meta.url), 'utf8');

test('country curriculum architecture records authorities and source provenance', () => {
  assert.match(migration, /create table if not exists public\.curriculum_authorities/i);
  assert.match(migration, /create table if not exists public\.curriculum_source_documents/i);
  assert.match(migration, /source_url text not null/i);
  assert.match(migration, /verification_status text not null default 'discovered'/i);
});

test('syllabus learning outcomes, practicals and assessment are separately represented', () => {
  assert.match(migration, /create table if not exists public\.curriculum_unit_outcomes/i);
  assert.match(migration, /create table if not exists public\.curriculum_practical_activities/i);
  assert.match(migration, /create table if not exists public\.curriculum_assessment_requirements/i);
  assert.match(migration, /procedure jsonb not null/i);
  assert.match(migration, /safety_requirements jsonb not null/i);
});

test('catalogue verification cannot be marked verified without complete review gates', () => {
  assert.match(migration, /create table if not exists public\.curriculum_catalog_verification/i);
  assert.match(migration, /syllabus_coverage = 100/i);
  assert.match(migration, /source_coverage = 100/i);
  assert.match(migration, /structure_reviewed/i);
  assert.match(migration, /outcomes_reviewed/i);
  assert.match(migration, /practicals_reviewed/i);
  assert.match(migration, /assessment_reviewed/i);
  assert.match(migration, /verified_by is not null/i);
  assert.match(migration, /verified_at is not null/i);
});

test('authoritative curriculum metadata is not exposed to browser roles', () => {
  for (const table of [
    'curriculum_authorities',
    'curriculum_source_documents',
    'curriculum_unit_outcomes',
    'curriculum_practical_activities',
    'curriculum_assessment_requirements',
    'curriculum_catalog_verification'
  ]) {
    assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`, 'i'));
    assert.match(migration, new RegExp(`revoke all on public\\.${table} from anon, authenticated`, 'i'));
  }
});

test('architecture keeps Uganda school Biology and tertiary Pharmacy authority paths separate', () => {
  assert.match(architecture, /N1|NCDC/i);
  assert.match(architecture, /P1–P3/);
  assert.match(architecture, /S1–S4/);
  assert.match(architecture, /S5–S6/);
  assert.match(architecture, /Pharmacy/i);
  assert.match(architecture, /Do not place tertiary pharmacy qualifications under NCDC school Biology/i);
});
