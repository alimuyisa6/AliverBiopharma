import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const gateman = await readFile(new URL('../lib/gateman.js', import.meta.url), 'utf8');

test('curriculum navigation authorization denials are logged without incrementing the auto-suspension incident counter', () => {
  assert.match(gateman, /const expectedCurriculumScopeDenial =\s*moduleName === 'curriculum-navigation' &&\s*Number\(err\?\.statusCode\) === 403;/);
  assert.match(gateman, /eventType: expectedHandoffAuthorizationDenial\s*\? 'admin_device_authorization_denied'\s*: 'curriculum_scope_authorization_denied'/);
  assert.match(gateman, /severity: 'low'/);
  assert.match(gateman, /\(expectedHandoffAuthorizationDenial \|\| expectedCurriculumScopeDenial\) && ctx\?\.userId/);
});

test('other repeated unauthorized requests retain the existing incident handling path', () => {
  assert.match(gateman, /else if \(ctx\?\.userId && \(err\?\.statusCode === 401 \|\| err\?\.statusCode === 403\) && !expectedAuthGate\) \{\s*await reportIncident/);
});
