import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';

process.env.SUPABASE_URL ||= 'https://career-hub-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'career-hub-test-service-role-key';
process.env.SUPABASE_ANON_KEY ||= 'career-hub-test-anon-key';
process.env.SESSION_FINGERPRINT_SALT ||= 'career-hub-test-fingerprint-salt';

const [{ handler }, { handler: adminHandler }, { supabase }, { rateLimiter }] = await Promise.all([
  import('../lib/career-hub.js'),
  import('../lib/career-hub-admin.js'),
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
    assert.equal(name, 'get_career_hub_candidate_profile_v3');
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

test('profile reads include backend-computed completeness and review history', async () => {
  const originalRpc = supabase.rpc;
  const originalCheck = rateLimiter.check;
  const profile = {
    profile: { user_id: 'session-owner-uuid', profile_status: 'draft' },
    completeness: { score: 42, is_complete: false, missing_required: ['Academic qualification'] },
    status_history: []
  };
  let rpcName;

  supabase.rpc = async name => {
    rpcName = name;
    return { data: profile, error: null };
  };
  rateLimiter.check = async () => true;

  try {
    const res = createResponse();
    await handler(createRequest(), res, 'profile', {
      authenticated: true,
      userId: 'session-owner-uuid',
      fingerprint: 'fingerprint-3'
    });

    assert.equal(rpcName, 'get_career_hub_candidate_profile_v3');
    assert.deepEqual(res.body.completeness, profile.completeness);
    assert.deepEqual(res.body.status_history, []);
  } finally {
    supabase.rpc = originalRpc;
    rateLimiter.check = originalCheck;
  }
});

test('profile submission delegates completeness and consent decisions to the database', async () => {
  const originalRpc = supabase.rpc;
  const originalCheck = rateLimiter.check;
  let rpcName;
  let rpcArgs;

  supabase.rpc = async (name, args) => {
    rpcName = name;
    rpcArgs = args;
    return {
      data: {
        success: false,
        status: 'draft',
        reason: 'current_match_processing_consent_required',
        completeness: { score: 86, is_complete: true, missing_required: [] }
      },
      error: null
    };
  };
  rateLimiter.check = async () => true;

  try {
    const req = createRequest('POST');
    req.query.path = 'submit_profile';
    req.headers['content-type'] = 'multipart/form-data';
    const res = createResponse();

    await handler(req, res, 'submit_profile', {
      authenticated: true,
      userId: 'session-owner-uuid',
      fingerprint: 'fingerprint-4'
    });

    assert.equal(rpcName, 'submit_career_hub_candidate_profile');
    assert.deepEqual(rpcArgs, { p_user_id: 'session-owner-uuid' });
    assert.equal(res.body.success, false);
    assert.equal(res.body.reason, 'current_match_processing_consent_required');
  } finally {
    supabase.rpc = originalRpc;
    rateLimiter.check = originalCheck;
  }
});

test('candidate review administration rejects administrators without its permission', async () => {
  const originalRpc = supabase.rpc;
  let databaseCalled = false;
  supabase.rpc = async () => {
    databaseCalled = true;
    return { data: {}, error: null };
  };

  try {
    await assert.rejects(
      adminHandler(createRequest(), createResponse(), 'review_queue', {
        authenticated: true,
        userId: 'admin-uuid',
        adminData: {
          admin_id: 'admin-uuid',
          admin_role: 'content_admin',
          mfa_enabled: true,
          permissions: { can_manage_career_hub: false }
        },
        trustedDeviceVerified: true,
        mfaVerifiedSession: true,
        adminSessionReferenceValid: true
      }),
      error => error.statusCode === 403
    );
    assert.equal(databaseCalled, false);
  } finally {
    supabase.rpc = originalRpc;
  }
});

test('candidate review queue is restricted to the authenticated administrator', async () => {
  const originalRpc = supabase.rpc;
  const originalCheck = rateLimiter.check;
  let rpcName;
  let rpcArgs;

  supabase.rpc = async (name, args) => {
    rpcName = name;
    rpcArgs = args;
    return { data: { status: 'submitted', candidates: [], count: 0 }, error: null };
  };
  rateLimiter.check = async () => true;

  try {
    const req = createRequest();
    req.query = { module: 'career-hub-admin', path: 'review_queue', status: 'submitted' };
    const res = createResponse();

    await adminHandler(req, res, 'review_queue', {
      authenticated: true,
      userId: 'admin-uuid',
      adminData: {
        admin_id: 'admin-uuid',
        admin_role: 'career_hub_admin',
        mfa_enabled: true,
        permissions: { can_manage_career_hub: true }
      },
      trustedDeviceVerified: true,
      mfaVerifiedSession: true,
      adminSessionReferenceValid: true,
      fingerprint: 'admin-fingerprint'
    });

    assert.equal(rpcName, 'get_career_hub_candidate_review_queue');
    assert.deepEqual(rpcArgs, {
      p_actor_id: 'admin-uuid',
      p_status: 'submitted',
      p_limit: 50
    });
    assert.equal(res.headers['Cache-Control'], 'private, no-store');
    assert.equal(res.body.count, 0);
  } finally {
    supabase.rpc = originalRpc;
    rateLimiter.check = originalCheck;
  }
});

test('administrator document review rejects malformed identifiers before storage access', async () => {
  const originalFrom = supabase.from;
  const originalCheck = rateLimiter.check;
  let databaseCalled = false;

  supabase.from = () => {
    databaseCalled = true;
    throw new Error('Document lookup should not occur');
  };
  rateLimiter.check = async () => true;

  try {
    const req = createRequest();
    req.query = {
      module: 'career-hub-admin',
      path: 'review_document',
      document_id: 'invalid-reference'
    };

    await assert.rejects(
      adminHandler(req, createResponse(), 'review_document', {
        authenticated: true,
        userId: 'admin-uuid',
        adminData: {
          admin_id: 'admin-uuid',
          admin_role: 'career_hub_admin',
          mfa_enabled: true,
          permissions: { can_manage_career_hub: true }
        },
        trustedDeviceVerified: true,
        mfaVerifiedSession: true,
        adminSessionReferenceValid: true,
        fingerprint: 'admin-fingerprint'
      }),
      error => error.statusCode === 400
    );

    assert.equal(databaseCalled, false);
  } finally {
    supabase.from = originalFrom;
    rateLimiter.check = originalCheck;
  }
});

test('candidate document review forwards the administrator scan attestation to the database', async () => {
  const originalRpc = supabase.rpc;
  const originalFrom = supabase.from;
  const originalCheck = rateLimiter.check;
  let rpcArgs;

  supabase.rpc = async (name, args) => {
    assert.equal(name, 'review_career_hub_candidate_document');
    rpcArgs = args;
    return { data: { success: true, status: 'approved', scan_status: 'clean' }, error: null };
  };
  supabase.from = () => ({ insert: async () => ({ error: null }) });
  rateLimiter.check = async () => true;

  try {
    const body = {
      document_id: '11111111-1111-4111-8111-111111111111',
      next_status: 'approved',
      scan_status: 'clean'
    };
    const req = Readable.from([JSON.stringify(body)]);
    req.method = 'POST';
    req.headers = { 'content-type': 'application/json' };
    req.query = { module: 'career-hub-admin', path: 'review_document' };
    req.socket = { remoteAddress: '127.0.0.1' };
    const res = createResponse();

    await adminHandler(req, res, 'review_document', {
      authenticated: true,
      userId: 'admin-uuid',
      adminData: {
        admin_id: 'admin-uuid',
        admin_role: 'career_hub_admin',
        mfa_enabled: true,
        permissions: { can_manage_career_hub: true }
      },
      trustedDeviceVerified: true,
      mfaVerifiedSession: true,
      adminSessionReferenceValid: true,
      fingerprint: 'admin-fingerprint'
    });

    assert.equal(rpcArgs.p_scan_status, 'clean');
    assert.equal(rpcArgs.p_actor_id, 'admin-uuid');
    assert.equal(res.body.success, true);
  } finally {
    supabase.rpc = originalRpc;
    supabase.from = originalFrom;
    rateLimiter.check = originalCheck;
  }
});

test('candidate matches are refreshed and returned by the backend for the authenticated user', async () => {
  const originalRpc = supabase.rpc;
  const originalCheck = rateLimiter.check;
  let rpcArgs;
  supabase.rpc = async (name, args) => {
    assert.equal(name, 'get_career_hub_candidate_matches');
    rpcArgs = args;
    return { data: { matches: [{ match_id: 'match-1', compatibility_status: 'strong' }] }, error: null };
  };
  rateLimiter.check = async () => true;
  try {
    const req = createRequest();
    req.query.path = 'matches';
    const res = createResponse();
    await handler(req, res, 'matches', {
      authenticated: true,
      userId: 'session-owner-uuid',
      fingerprint: 'fingerprint-match'
    });
    assert.deepEqual(rpcArgs, { p_user_id: 'session-owner-uuid' });
    assert.equal(res.body.matches[0].compatibility_status, 'strong');
  } finally {
    supabase.rpc = originalRpc;
    rateLimiter.check = originalCheck;
  }
});
