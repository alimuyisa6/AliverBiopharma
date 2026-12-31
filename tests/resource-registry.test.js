import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('resource catalogue configuration is protected by database permissions', async () => {
  const migration = await read('../supabase/migrations/20261231170000_resource_catalogue_configuration.sql');
  for (const table of [
    'platform_resource_categories',
    'platform_resource_types',
    'platform_resource_page_content',
  ]) {
    assert.match(migration, new RegExp(`create table if not exists public\\.${table}`));
    assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`));
    assert.match(migration, new RegExp(`revoke all on public\\.${table} from anon, authenticated`));
  }
});

test('resource overview and counts are resolved by backend database queries', async () => {
  const resources = await read('../lib/resources.js');
  const navigation = await read('../lib/curriculum-navigation.js');
  assert.match(resources, /from\('platform_resource_categories'\)/);
  assert.match(resources, /from\('platform_resource_types'\)/);
  assert.match(resources, /from\('platform_resource_page_content'\)/);
  assert.match(resources, /getCurriculumResourceCounts/);
  assert.match(resources, /requestedCategory === 'all'/);
  assert.match(navigation, /export async function getCurriculumResourceCounts/);
});

test('resource page consumes backend-filtered catalogue and copy', async () => {
  const page = await read('../src/features/resources/ResourcesView.jsx');
  assert.match(page, /getResourceOverview/);
  assert.match(page, /overview\.resources/);
  assert.match(page, /pageContent\.hero/);
  assert.match(page, /resource\.browse_route/);
  assert.doesNotMatch(page, /RESOURCE_REGISTRY/);
  assert.doesNotMatch(page, /getCurriculumTree/);
  assert.doesNotMatch(page, /resourcesHeroImage/);
  assert.doesNotMatch(page, /resourceCardImages/);
  assert.doesNotMatch(page, /\/resources\/preview/);
});

test('React route table only binds supported resource page components', async () => {
  const app = await read('../src/App.jsx');
  assert.match(app, /const DYNAMIC_RESOURCE_ROUTES = \{/);
  assert.doesNotMatch(app, /RESOURCE_REGISTRY/);
  const migration = await read('../supabase/migrations/20261231170000_resource_catalogue_configuration.sql');
  const resourceSeed = migration.split('insert into public.platform_resource_types')[1].split('on conflict')[0];
  const configuredKeys = [...resourceSeed.matchAll(/^  \\('([a-z_]+)'/gm)].map((match) => match[1]);
  const routeKeys = [...app.matchAll(/^  ([a-z_]+): \\{ component:/gm)].map((match) => match[1]);
  assert.deepEqual(configuredKeys, routeKeys);
});
