import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL ||= 'https://career-hub-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'career-hub-test-service-role-key';
process.env.SUPABASE_ANON_KEY ||= 'career-hub-test-anon-key';
process.env.SESSION_FINGERPRINT_SALT ||= 'career-hub-test-fingerprint-salt';

const [
  { handler: employerHandler },
  { handler: opportunityHandler },
  { handler: employerDocumentHandler },
  { handler: candidateHandler },
  { supabase },
  { rateLimiter }
] = await Promise.all([
  import('../lib/career-hub-employers.js'),
  import('../lib/career-hub-opportunities.js'),
  import('../lib/career-hub-employer-documents.js'),
  import('../lib/career-hub.js'),
  import('../lib/core.js'),
  import('../lib/security-middleware.js')
]);

function response() {
  return {
    statusCode: null,
    body: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    setHeader(name, value) { this.headers[name] = value; return this; }
  };
}

function request(method, body) {
  const payload = Buffer.from(JSON.stringify(body ?? {}));
  return {
    method,
    headers: { 'content-type': 'application/json', 'user-agent': 'AliverBiopharm-test' },
    query: {},
    socket: { remoteAddress: '127.0.0.1' },
    on(event, callback) {
      if (event === 'data') queueMicrotask(() => callback(payload));
      if (event === 'end') queueMicrotask(() => callback());
      return this;
    },
    destroy() {}
  };
}

function mockUnblockedIpLookup() {
  const originalFrom = supabase.from;
  supabase.from = function (table) {
    if (table !== 'blocked_ips') return originalFrom.call(this, table);
    return {
      select() { return this; },
      eq() { return this; },
      maybeSingle: async () => ({ data: null, error: null })
    };
  };
  return () => {
    supabase.from = originalFrom;
  };
}

const userContext = {
  authenticated: true,
  userId: '11111111-1111-4111-8111-111111111111',
  fingerprint: 'career-hub-employer-test'
};

test('employer terms acceptance rejects malformed identifiers before database access', async () => {
  const originalRpc = supabase.rpc;
  const originalCheck = rateLimiter.check;
  const restoreIpLookup = mockUnblockedIpLookup();
  let called = false;
  supabase.rpc = async () => { called = true; throw new Error('RPC should not run'); };
  rateLimiter.check = async () => true;
  try {
    await assert.rejects(
      employerHandler(request('POST', { policy_id: 'bad', employer_id: 'bad' }), response(), 'accept_terms', userContext),
      error => error.statusCode === 400
    );
    assert.equal(called, false);
  } finally {
    restoreIpLookup();
    supabase.rpc = originalRpc;
    rateLimiter.check = originalCheck;
  }
});

test('employer verification uploads reject unsupported file types before storage access', async () => {
  const originalRpc = supabase.rpc;
  const originalCheck = rateLimiter.check;
  const restoreIpLookup = mockUnblockedIpLookup();
  let called = false;
  supabase.rpc = async () => { called = true; throw new Error('RPC should not run'); };
  rateLimiter.check = async () => true;
  try {
    await assert.rejects(
      employerDocumentHandler(request('POST', {
        employer_id: '11111111-1111-4111-8111-111111111111',
        document_type: 'registration_certificate',
        filename: 'certificate.exe',
        mime_type: 'application/octet-stream',
        byte_size: 120
      }), response(), 'request_upload', userContext),
      error => error.statusCode === 400
    );
    assert.equal(called, false);
  } finally {
    restoreIpLookup();
    supabase.rpc = originalRpc;
    rateLimiter.check = originalCheck;
  }
});

test('opportunity draft requests reject unexpected fields before database access', async () => {
  const originalRpc = supabase.rpc;
  const originalCheck = rateLimiter.check;
  const restoreIpLookup = mockUnblockedIpLookup();
  let called = false;
  supabase.rpc = async () => { called = true; throw new Error('RPC should not run'); };
  rateLimiter.check = async () => true;
  try {
    await assert.rejects(
      opportunityHandler(request('POST', {
        employer_id: '11111111-1111-4111-8111-111111111111',
        unexpected: true
      }), response(), 'save_draft', userContext),
      error => error.statusCode === 400
    );
    assert.equal(called, false);
  } finally {
    restoreIpLookup();
    supabase.rpc = originalRpc;
    rateLimiter.check = originalCheck;
  }
});

test('candidate introduction withdrawal rejects malformed references before database access', async () => {
  const originalRpc = supabase.rpc;
  const originalCheck = rateLimiter.check;
  const restoreIpLookup = mockUnblockedIpLookup();
  let called = false;
  supabase.rpc = async () => { called = true; throw new Error('RPC should not run'); };
  rateLimiter.check = async () => true;
  try {
    await assert.rejects(
      candidateHandler(request('POST', { request_id: 'not-a-uuid', reason: null }), response(), 'withdraw_introduction', userContext),
      error => error.statusCode === 400
    );
    assert.equal(called, false);
  } finally {
    restoreIpLookup();
    supabase.rpc = originalRpc;
    rateLimiter.check = originalCheck;
  }
});
