import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL ||= 'https://career-hub-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'career-hub-test-service-role-key';
process.env.SUPABASE_ANON_KEY ||= 'career-hub-test-anon-key';
process.env.SESSION_FINGERPRINT_SALT ||= 'career-hub-test-fingerprint-salt';

const [{ handler }, { supabase }, { rateLimiter }] = await Promise.all([
  import('../lib/career-hub-documents.js'),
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
    query: { module: 'career-hub-documents', path: 'download_document' },
    socket: { remoteAddress: '127.0.0.1' }
  };
}

test('private document endpoints require an authenticated session', async () => {
  await assert.rejects(
    handler(createRequest(), createResponse(), 'download_document', {
      authenticated: false
    }),
    error => error.statusCode === 401
  );
});

test('document download rejects malformed identifiers before storage access', async () => {
  const originalCheck = rateLimiter.check;
  const originalFrom = supabase.from;
  let storageAccessed = false;

  rateLimiter.check = async () => true;
  supabase.from = () => {
    storageAccessed = true;
    throw new Error('Storage metadata should not be queried');
  };

  try {
    const req = createRequest();
    req.query.document_id = 'not-a-uuid';

    await assert.rejects(
      handler(req, createResponse(), 'download_document', {
        authenticated: true,
        userId: 'candidate-uuid',
        fingerprint: 'candidate-fingerprint'
      }),
      error => error.statusCode === 400
    );

    assert.equal(storageAccessed, false);
  } finally {
    rateLimiter.check = originalCheck;
    supabase.from = originalFrom;
  }
});

test('document upload rejects empty or unrecognized metadata before database writes', async () => {
  const originalCheck = rateLimiter.check;
  const originalRpc = supabase.rpc;
  let databaseCalled = false;

  rateLimiter.check = async () => true;
  supabase.rpc = async () => {
    databaseCalled = true;
    throw new Error('Database writes should not occur');
  };

  try {
    const req = createRequest('POST');
    req.query.path = 'request_upload';
    req.headers['content-type'] = 'multipart/form-data';

    await assert.rejects(
      handler(req, createResponse(), 'request_upload', {
        authenticated: true,
        userId: 'candidate-uuid',
        fingerprint: 'candidate-fingerprint'
      }),
      error => error.statusCode === 400
    );

    assert.equal(databaseCalled, false);
  } finally {
    rateLimiter.check = originalCheck;
    supabase.rpc = originalRpc;
  }
});
