import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const chat = read('../lib/chat.js');
const ai = read('../lib/ai-assistant.js');
const adPage = read('../src/pages/AdvertiseCreate.jsx');
const aiMigration = read('../supabase/migrations/20261215140000_harden_ai_tutor_quota_and_classroom_participants.sql');
const ads = read('../lib/ads.js');
const classroom = read('../lib/classroom.js');
const membershipMigration = read('../supabase/migrations/20261215140000_harden_ai_tutor_quota_and_classroom_participants.sql');
const backendMigration = read('../supabase/migrations/20261215141000_route_sensitive_writes_through_backend.sql');

test('support chat rejects inactive rooms and protects administrator messages', () => {
  assert.match(backendMigration, /v_room\.status <> 'active'/);
  assert.match(backendMigration, /v_sender_type <> 'user'/);
  assert.match(chat, /\.eq\('status', 'requested'\)/);
  assert.match(chat, /send_support_chat_message_atomically/);
  assert.match(chat, /delete_support_chat_message_atomically/);
  assert.match(backendMigration, /revoke insert, update, delete on public\.chat_messages from anon, authenticated/i);
  assert.match(backendMigration, /send_support_chat_message_atomically/);
  assert.match(backendMigration, /send_classroom_message_atomically/);
});

test('AI Tutor ignores client-authored assistant history and consumes a backend quota', () => {
  assert.match(ai, /latestIncoming\?\.role !== 'user'/);
  assert.match(ai, /append_ai_tutor_message/);
  assert.match(ai, /consume_ai_tutor_quota/);
  assert.match(ai, /ai_tutor_conversations/);
  assert.match(ai, /X-Aliver-Conversation-Id/);
  assert.match(aiMigration, /create table if not exists public\.ai_tutor_conversations/);
  assert.match(aiMigration, /append_ai_tutor_message/);
  assert.match(membershipMigration, /request_count integer not null default 0/);
  assert.match(membershipMigration, /v_count <= 30/);
});

test('advertising derives anonymous identity on the server and records impressions atomically', () => {
  assert.match(ads, /createHmac\('sha256'/);
  assert.match(ads, /record_ad_impression_atomically/);
  assert.match(ads, /submit_ad_payment_reference_atomically/);
  assert.match(ads, /fn_submit_ad_campaign_placement/);
  assert.match(ads, /fn_calculate_ad_price/);
  assert.match(adPage, /getAdPriceQuote/);
  assert.doesNotMatch(adPage, /base_price_amount[\s\S]{0,180}price_multiplier/);
  assert.doesNotMatch(ads, /getUserClient\(/);
  assert.match(backendMigration, /record_ad_impression_atomically/);
  assert.match(backendMigration, /submit_ad_payment_reference_atomically/);
  assert.match(backendMigration, /revoke all on function public\.fn_submit_ad_campaign_placement/);
});

test('classroom membership transitions are atomic and active membership gates chat reads', () => {
  assert.match(classroom, /create_classroom_with_tutor_atomically/);
  assert.match(backendMigration, /send_classroom_message_atomically/);
  assert.match(classroom, /join_classroom_atomically/);
  assert.match(classroom, /send_classroom_message_atomically/);
  assert.match(classroom, /leave_classroom_atomically/);
  assert.match(classroom, /end_classroom_atomically/);
  assert.match(classroom, /requireActiveClassroomParticipant\(room_id, ctx\)/);
  assert.match(membershipMigration, /prevent_classroom_participant_privilege_changes/);
  assert.match(backendMigration, /revoke insert, update, delete on public\.classroom_participants from anon, authenticated/i);
  assert.match(backendMigration, /revoke insert, update, delete on public\.classroom_messages from anon, authenticated/i);
});
