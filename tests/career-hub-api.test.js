import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL ||= 'https://career-hub-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'career-hub-test-service-role-key';
process.env.SUPABASE_ANON_KEY ||= 'career-hub-test-anon-key';
process.env.SESSION_FINGERPRINT_SALT ||= 'career-hub-test-fingerprint-salt';

const [{ handler }, { supabase }, { rateLimiter }] = await Promise.all([
  import('../lib/career-hub.js'),
  import('../lib/core.js'),
  import('../lib/security-middleware.js')
]);

function createResponse() {
  return {
    statusCode: null,
    body: null,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(value) {
      this.body = value;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
    }
  };
}

function createRequest(method = 'GET') {
  return {
    method,
    headers: {},
    query: { module: 'career-hub', path: 'taxonomy' },
    socket: { remoteAddress: '127.0.0.1' }
  };
}

test('unauthenticated requests are rejected before data access', async () => {
  const res = createResponse();
  await assert.rejects(
    handler(createRequest(), res, 'taxonomy', { authenticated: false }),
    error => error.statusCode === 401
  );
});

test('taxonomy reads use the backend catalogue and private response caching', async () => {
  const originalRpc = supabase.rpc;
  const originalCheck = rateLimiter.check;
  const catalogue = { disciplines: [{ id: 'd1', name: 'Biology' }] };
  let rpcName;

  supabase.rpc = async name => {
    rpcName = name;
    return { data: catalogue, error: null };
  };
  rateLimiter.check = async () => true;

  try {
    const res = createResponse();
    await handler(createRequest(), res, 'taxonomy', {
      authenticated: true,
      userId: 'candidate-1',
      fingerprint: 'fingerprint-1'
    });

    assert.equal(rpcName, 'get_career_hub_taxonomy');
    assert.deepEqual(res.body, catalogue);
    assert.equal(res.headers['Cache-Control'], 'private, no-store');
  } finally {
    supabase.rpc = originalRpc;
    rateLimiter.check = originalCheck;
  }
});

test('profile reads derive ownership from the authenticated session', async () => {
  const originalRpc = supabase.rpc;
  const originalCheck = rateLimiter.check;
  let rpcArgs;

  supabase.rpc = async (name, args) => {
    assert.equal(name, 'get_career_hub_candidate_profile');
    rpcArgs = args;
    return { data: { profile: { user_id: args.p_user_id } }, error: null };
  };
  rateLimiter.check = async () => true;

  try {
    const res = createResponse();
    await handler(createRequest(), res, 'profile', {
      authenticated: true,
      userId: 'session-owner-uuid',
      fingerprint: 'fingerprint-2'
    });

    assert.deepEqual(rpcArgs, { p_user_id: 'session-owner-uuid' });
    assert.equal(res.body.profile.user_id, 'session-owner-uuid');
  } finally {
    supabase.rpc = originalRpc;
    rateLimiter.check = originalCheck;
  }
});

test('unknown operations do not invoke database functions', async () => {
  const originalRpc = supabase.rpc;
  supabase.rpc = async () => {
    throw new Error('Database access should not occur');
  };

  try {
    await assert.rejects(
      handler(createRequest(), createResponse(), 'internal-debug', {
        authenticated: true,
        userId: 'candidate-1'
      }),
      error => error.statusCode === 404
    );
  } finally {
    supabase.rpc = originalRpc;
  }
});
