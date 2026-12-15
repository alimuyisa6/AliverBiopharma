import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const chat = read('../lib/chat.js');
const ai = read('../lib/ai-assistant.js');
const ads = read('../lib/ads.js');
const classroom = read('../lib/classroom.js');
const membershipMigration = read('../supabase/migrations/20261215140000_harden_ai_tutor_quota_and_classroom_participants.sql');
const backendMigration = read('../supabase/migrations/20261215141000_route_sensitive_writes_through_backend.sql');

test('support chat rejects inactive rooms and protects administrator messages', () => {
  assert.match(chat, /room\.status !== 'active'/);
  assert.match(chat, /msg\.sender_type !== 'user'/);
  assert.match(chat, /\.eq\('status', 'requested'\)/);
  assert.match(backendMigration, /revoke insert, update, delete on public\.chat_messages from anon, authenticated/i);
});

test('AI Tutor ignores client-authored assistant history and consumes a backend quota', () => {
  assert.match(ai, /filter\(\(message\) => message\.role === 'user'\)/);
  assert.match(ai, /trustedMessages = latestMessage \? \[\{ role: 'user'/);
  assert.match(ai, /consume_ai_tutor_quota/);
  assert.match(membershipMigration, /request_count integer not null default 0/);
  assert.match(membershipMigration, /v_count <= 30/);
});

test('advertising derives anonymous identity on the server and records impressions atomically', () => {
  assert.match(ads, /createHmac\('sha256'/);
  assert.match(ads, /record_ad_impression_atomically/);
  assert.match(ads, /fn_submit_ad_campaign_placement/);
  assert.doesNotMatch(ads, /getUserClient\(/);
  assert.match(backendMigration, /record_ad_impression_atomically/);
  assert.match(backendMigration, /revoke all on function public\.fn_submit_ad_campaign_placement/);
});

test('classroom membership transitions are atomic and active membership gates chat reads', () => {
  assert.match(classroom, /join_classroom_atomically/);
  assert.match(classroom, /leave_classroom_atomically/);
  assert.match(classroom, /end_classroom_atomically/);
  assert.match(classroom, /requireActiveClassroomParticipant\(room_id, ctx\)/);
  assert.match(membershipMigration, /prevent_classroom_participant_privilege_changes/);
  assert.match(backendMigration, /revoke insert, update, delete on public\.classroom_participants from anon, authenticated/i);
  assert.match(backendMigration, /revoke insert, update, delete on public\.classroom_messages from anon, authenticated/i);
});
