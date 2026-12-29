import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSharedCounterClient } from '../lib/shared-counters.js';

function createRedisMock() {
  const counts = new Map();
  const expiries = new Set();
  const requests = [];

  const fetchImpl = async (url, options) => {
    requests.push({ url, options });
    const commands = JSON.parse(options.body);
    const results = commands.map(([command, key, amount]) => {
      if (command === 'INCR' || command === 'INCRBY') {
        const increment = command === 'INCR' ? 1 : Number(amount);
        const next = (counts.get(key) || 0) + increment;
        counts.set(key, next);
        return { result: next };
      }

      if (command === 'EXPIRE') {
        if (expiries.has(key)) return { result: 0 };
        expiries.add(key);
        return { result: 1 };
      }

      return { error: 'Unsupported command' };
    });

    return {
      ok: true,
      status: 200,
      json: async () => results
    };
  };

  return { fetchImpl, counts, expiries, requests };
}

test('shared Redis counter increments atomically across concurrent calls and sets one fixed-window expiry', async () => {
  const redis = createRedisMock();
  const increment = createSharedCounterClient({
    url: 'https://redis.example/',
    token: 'test-token',
    fetchImpl: redis.fetchImpl
  });

  const values = await Promise.all(
    Array.from({ length: 64 }, () => increment('gateman:incident:v1:user-1', 900))
  );

  assert.deepEqual(values.sort((a, b) => a - b), Array.from({ length: 64 }, (_, index) => index + 1));
  assert.equal(redis.expiries.size, 1);
  assert.equal(redis.counts.get('gateman:incident:v1:user-1'), 64);
  assert.equal(redis.requests.length, 64);
  assert.equal(redis.requests[0].url, 'https://redis.example/pipeline');
  assert.deepEqual(JSON.parse(redis.requests[0].options.body), [
    ['INCR', 'gateman:incident:v1:user-1'],
    ['EXPIRE', 'gateman:incident:v1:user-1', '900', 'NX']
  ]);
});

test('shared counter supports atomic weighted increments', async () => {
  const redis = createRedisMock();
  const increment = createSharedCounterClient({
    url: 'https://redis.example',
    token: 'test-token',
    fetchImpl: redis.fetchImpl
  });

  assert.equal(await increment('security:ip-reputation:v1:hash', 900, 6), 6);
  assert.deepEqual(JSON.parse(redis.requests[0].options.body), [
    ['INCRBY', 'security:ip-reputation:v1:hash', '6'],
    ['EXPIRE', 'security:ip-reputation:v1:hash', '900', 'NX']
  ]);
});

test('shared counter rejects missing Redis credentials', async () => {
  const increment = createSharedCounterClient({ url: '', token: '', fetchImpl: async () => ({}) });
  await assert.rejects(() => increment('counter:test', 60), /configuration is unavailable/);
});

test('shared counter rejects invalid keys and expiry windows', async () => {
  const redis = createRedisMock();
  const increment = createSharedCounterClient({
    url: 'https://redis.example',
    token: 'test-token',
    fetchImpl: redis.fetchImpl
  });

  await assert.rejects(() => increment('', 60), /valid shared counter key/);
  await assert.rejects(() => increment('counter:test', 0), /between 1 and 86400/);
  await assert.rejects(() => increment('counter:test', 60, 0), /between 1 and 1000000/);
  assert.equal(redis.requests.length, 0);
});

test('shared counter rejects Redis HTTP and command failures', async () => {
  const unavailable = createSharedCounterClient({
    url: 'https://redis.example',
    token: 'test-token',
    fetchImpl: async () => ({ ok: false, status: 503 })
  });
  await assert.rejects(() => unavailable('counter:test', 60), /status 503/);

  const commandFailure = createSharedCounterClient({
    url: 'https://redis.example',
    token: 'test-token',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => [{ result: 1 }, { error: 'Redis command failed' }]
    })
  });
  await assert.rejects(() => commandFailure('counter:test', 60), /command failed/);
});

test('security-sensitive rate limits and incident thresholds do not depend on instance memory', () => {
  const gateman = readFileSync(new URL('../lib/gateman.js', import.meta.url), 'utf8');
  const publicApi = readFileSync(new URL('../lib/public-api.js', import.meta.url), 'utf8');
  const securityMiddleware = readFileSync(new URL('../lib/security-middleware.js', import.meta.url), 'utf8');
  const threatShield = readFileSync(new URL('../lib/threat-shield.js', import.meta.url), 'utf8');
  const analytics = readFileSync(new URL('../lib/analytics.js', import.meta.url), 'utf8');
  const countryScope = readFileSync(new URL('../lib/curriculum-country.js', import.meta.url), 'utf8');
  const curriculum = readFileSync(new URL('../lib/curriculum.js', import.meta.url), 'utf8');
  const onboarding = readFileSync(new URL('../lib/onboarding.js', import.meta.url), 'utf8');
  const profile = readFileSync(new URL('../lib/profile.js', import.meta.url), 'utf8');

  assert.match(gateman, /incrementSharedCounter/);
  assert.doesNotMatch(gateman, /userIncidentCounters|bumpUserIncident|setInterval/);
  assert.match(gateman, /ignoreDuplicates:\s*true/);
  assert.match(gateman, /rateLimitResult\.unavailable/);
  assert.match(publicApi, /incrementSharedCounter/);
  assert.doesNotMatch(publicApi, /rateBuckets/);
  assert.match(publicApi, /await consumeRateLimit/);
  assert.match(securityMiddleware, /process\.env\.NODE_ENV === 'production'/);
  assert.match(securityMiddleware, /unavailable:\s*true/);
  assert.match(securityMiddleware, /throw new SecurityError\('Security checks are temporarily unavailable\. Please retry later\.', 503\)/);
  assert.match(threatShield, /await bumpReputation/);
  assert.match(threatShield, /getDistributedCache/);
  assert.match(threatShield, /setDistributedCache/);
  assert.doesNotMatch(threatShield, /ipReputation|blockCache/);
  assert.doesNotMatch(analytics, /consentCache/);
  assert.match(publicApi, /API rate limiting is temporarily unavailable/);
  assert.match(countryScope, /getDistributedCache/);
  assert.match(countryScope, /setDistributedCache/);
  assert.match(countryScope, /deleteDistributedCache/);
  assert.doesNotMatch(countryScope, /const countryScopeCache\s*=\s*new Map/);
  assert.match(onboarding, /await invalidateLearningCountryScope\(ctx\.userId\)/);
  assert.match(curriculum, /getDistributedCache/);
  assert.match(curriculum, /setDistributedCache/);
  assert.match(curriculum, /deleteDistributedCache/);
  assert.doesNotMatch(curriculum, /const scopeCache\s*=\s*new Map/);
  assert.match(onboarding, /await invalidateUserScopeCache\(ctx\.userId\)/);
  assert.match(profile, /await invalidateUserScopeCache\(ctx\.userId\)/);
});
