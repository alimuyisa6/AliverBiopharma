import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../supabase/migrations/20261230140000_expand_country_curriculum_architecture.sql', import.meta.url), 'utf8');
const architecture = await readFile(new URL('../docs/curriculum/country-specific-curriculum-architecture.md', import.meta.url), 'utf8');
const biology = await readFile(new URL('../docs/curriculum/uganda-biology-source-register.md', import.meta.url), 'utf8');
const pharmacy = await readFile(new URL('../docs/curriculum/uganda-pharmacy-source-register.md', import.meta.url), 'utf8');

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
  assert.match(migration, /verification_stage in \('discovered', 'sourced', 'structured', 'authored', 'reviewed', 'verified', 'superseded'\)/i);
  assert.match(migration, /where catalog\.status = 'active'/i);
  assert.match(migration, /verification\.verification_stage = 'verified'/i);
  assert.match(migration, /create or replace function public\.guard_curriculum_catalog_activation/i);
  assert.match(migration, /create trigger trg_guard_curriculum_catalog_activation/i);
  assert.match(migration, /alter table public\.curriculum_authorities enable row level security/i);
  assert.match(migration, /revoke all on public\.curriculum_catalog_verification from anon, authenticated/i);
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

test('current product scope is Biology and Pharmacy only', () => {
  assert.match(architecture, /two curriculum families only/i);
  assert.match(architecture, /Do not add Primary Science Foundations, Chemistry, Physics or other curriculum sections/i);
  assert.match(architecture, /Biology and Pharmacy remain separate pathways/i);
});

test('Biology programmes and versions remain distinct', () => {
  assert.match(biology, /Revised Lower Secondary Biology/);
  assert.match(biology, /AEP Biology/);
  assert.match(biology, /Advanced Secondary Biology/);
  assert.match(biology, /2019 reference only/);
  assert.match(biology, /Do not merge AEP levels into the ordinary Senior 1–4 pathway/);
});

test('Biology source register excludes primary curriculum expansion', () => {
  assert.match(biology, /No primary-school curriculum, Primary Science Foundations, Chemistry or Physics pathway is part of the current product scope/);
  assert.doesNotMatch(biology, /P1-P3 use a thematic curriculum/);
  assert.doesNotMatch(biology, /P4 Integrated Science/);
});

test('Pharmacy diploma and bachelor standards are not conflated', () => {
  assert.match(pharmacy, /Diploma in Pharmacy/);
  assert.match(pharmacy, /Bachelor of Pharmacy/);
  assert.match(pharmacy, /three-year programme with two semesters per year/);
  assert.match(pharmacy, /not itself a complete university semester-by-semester syllabus/);
  assert.match(architecture, /Do not combine the Diploma module structure with the Bachelor minimum-standards course matrix/);
});


test('active catalogue identity, verification evidence and curriculum mappings are immutable', () => {
  assert.match(migration, /create or replace function public\\.guard_active_curriculum_catalog_identity/i);
  assert.match(migration, /before update of country_code, authority, qualification_level, subject_name, curriculum_version/i);
  assert.match(migration, /create or replace function public\\.guard_active_curriculum_evidence_mutation/i);
  for (const table of [
    'curriculum_authorities',
    'curriculum_source_documents',
    'curriculum_catalog_groups',
    'curriculum_catalog_verification',
    'curriculum_unit_outcomes',
    'curriculum_practical_activities',
    'curriculum_assessment_requirements'
  ]) {
    assert.match(migration, new RegExp(`create trigger trg_lock_active_${table}`, 'i'));
  }
});

test('catalogue and level uniqueness reuse existing database constraints', () => {
  assert.doesNotMatch(migration, /create unique index if not exists curriculum_catalog_groups_catalog_group_unique/i);
  assert.doesNotMatch(migration, /create unique index if not exists level_ui_config_level_id_unique/i);
});
