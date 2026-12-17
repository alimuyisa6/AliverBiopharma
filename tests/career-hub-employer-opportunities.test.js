import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL ||= 'https://career-hub-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'career-hub-test-service-role-key';
process.env.SUPABASE_ANON_KEY ||= 'career-hub-test-anon-key';
process.env.SESSION_FINGERPRINT_SALT ||= 'career-hub-test-fingerprint-salt';

const [
  { handler: employerHandler },
  { handler: opportunityHandler },
  { supabase },
  { rateLimiter }
] = await Promise.all([
  import('../lib/career-hub-employers.js'),
  import('../lib/career-hub-opportunities.js'),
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

function createRequest(method = 'GET', module = 'career-hub-employers', path = 'workspace') {
  return {
    method,
    headers: {},
    query: { module, path },
    socket: { remoteAddress: '127.0.0.1' }
  };
}

function authenticatedContext() {
  return {
    authenticated: true,
    userId: '9c8d1b5c-6b1f-4d1a-8a0a-2c6b2f2d9a11',
    fingerprint: 'career-hub-test-fingerprint'
  };
}

test('employer workspace is scoped to the authenticated user', async () => {
  const originalRpc = supabase.rpc;
  const originalCheck = rateLimiter.check;
  let args;

  supabase.rpc = async (name, values) => {
    assert.equal(name, 'get_career_hub_employer_workspace');
    args = values;
    return { data: { employers: [], opportunities: [] }, error: null };
  };
  rateLimiter.check = async () => true;

  try {
    const res = createResponse();
    await employerHandler(createRequest(), res, 'workspace', authenticatedContext());
    assert.deepEqual(args, { p_user_id: authenticatedContext().userId });
    assert.deepEqual(res.body, { employers: [], opportunities: [] });
    assert.equal(res.headers['Cache-Control'], 'private, no-store');
  } finally {
    supabase.rpc = originalRpc;
    rateLimiter.check = originalCheck;
  }
});

test('employer registration rejects incomplete payloads before database access', async () => {
  const originalRpc = supabase.rpc;
  const originalCheck = rateLimiter.check;
  let databaseCalled = false;

  supabase.rpc = async () => {
    databaseCalled = true;
    throw new Error('Database must not be reached');
  };
  rateLimiter.check = async () => true;

  try {
    const req = createRequest('POST', 'career-hub-employers', 'register');
    req.headers['content-type'] = 'multipart/form-data';
    req.body = {
      legal_name: 'Example Scientific Ltd',
      display_name: 'Example Scientific',
      organization_type: 'laboratory',
      country_code: 'UG',
      contact_email: 'recruitment@example.org',
      is_verified: true
    };

    await assert.rejects(
      employerHandler(req, createResponse(), 'register', authenticatedContext()),
      error => error.statusCode === 400
    );
    assert.equal(databaseCalled, false);
  } finally {
    supabase.rpc = originalRpc;
    rateLimiter.check = originalCheck;
  }
});

test('opportunity listing sends only validated filters to the backend', async () => {
  const originalRpc = supabase.rpc;
  const originalCheck = rateLimiter.check;
  let args;

  supabase.rpc = async (name, values) => {
    assert.equal(name, 'get_career_hub_opportunity_catalogue');
    args = values;
    return { data: { opportunities: [], count: 0, limit: 20, offset: 0 }, error: null };
  };
  rateLimiter.check = async () => true;

  try {
    const req = createRequest('GET', 'career-hub-opportunities', 'list');
    req.query = {
      module: 'career-hub-opportunities',
      path: 'list',
      country_code: 'ug',
      search: 'pharmacist',
      limit: '10'
    };

    const res = createResponse();
    await opportunityHandler(req, res, 'list', authenticatedContext());
    assert.deepEqual(args.p_filters, {
      limit: 10,
      offset: 0,
      country_code: 'UG',
      search: 'pharmacist'
    });
    assert.equal(res.body.count, 0);
  } finally {
    supabase.rpc = originalRpc;
    rateLimiter.check = originalCheck;
  }
});

test('opportunity detail rejects malformed identifiers before database access', async () => {
  const originalRpc = supabase.rpc;
  const originalCheck = rateLimiter.check;
  let databaseCalled = false;

  supabase.rpc = async () => {
    databaseCalled = true;
    throw new Error('Database must not be reached');
  };
  rateLimiter.check = async () => true;

  try {
    const req = createRequest('GET', 'career-hub-opportunities', 'detail');
    req.query.opportunity_id = 'invalid-id';

    await assert.rejects(
      opportunityHandler(req, createResponse(), 'detail', authenticatedContext()),
      error => error.statusCode === 400
    );
    assert.equal(databaseCalled, false);
  } finally {
    supabase.rpc = originalRpc;
    rateLimiter.check = originalCheck;
  }
});

test('opportunity drafts reject incomplete payloads before database access', async () => {
  const originalRpc = supabase.rpc;
  const originalCheck = rateLimiter.check;
  let databaseCalled = false;

  supabase.rpc = async () => {
    databaseCalled = true;
    throw new Error('Database must not be reached');
  };
  rateLimiter.check = async () => true;

  try {
    const req = createRequest('POST', 'career-hub-opportunities', 'save_draft');
    req.headers['content-type'] = 'multipart/form-data';
    req.body = {
      employer_id: '9c8d1b5c-6b1f-4d1a-8a0a-2c6b2f2d9a11',
      is_verified: true
    };

    await assert.rejects(
      opportunityHandler(req, createResponse(), 'save_draft', authenticatedContext()),
      error => error.statusCode === 400
    );
    assert.equal(databaseCalled, false);
  } finally {
    supabase.rpc = originalRpc;
    rateLimiter.check = originalCheck;
  }
});
