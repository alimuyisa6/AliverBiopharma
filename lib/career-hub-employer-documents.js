import { supabase, auditLog, getClientIp } from './core.js';
import {
  parseAndValidateBody,
  requireAuth,
  rateLimiter,
  SecurityError
} from './security-middleware.js';

const BUCKET = 'career-hub-private';
const MAX_FILE_SIZE = 15728640;
const UPLOAD_URL_TTL = 7200;
const DOWNLOAD_URL_TTL = 120;
const DOCUMENT_TYPES = new Set([
  'registration_certificate',
  'operating_license',
  'tax_registration',
  'authorization_letter',
  'other'
]);
const MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png'
]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const FILENAME_PATTERN = /^[a-z0-9][a-z0-9 _().-]{0,179}\.(pdf|docx|jpg|jpeg|png)$/i;

export async function handler(req, res, path, ctx) {
  requireAuth(ctx);

  if (req.method === 'GET' && path === 'download_document') {
    await enforceLimit(req, ctx, 'career_hub_read');
    const documentId = req.query?.document_id;
    if (typeof documentId !== 'string' || !UUID_PATTERN.test(documentId)) {
      throw new SecurityError('Invalid document reference.', 400);
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json(await createDownloadUrl(ctx, req, documentId));
  }

  if (req.method === 'POST') {
    await enforceLimit(req, ctx, 'career_hub_write');
    res.setHeader('Cache-Control', 'private, no-store');
    const body = await parseAndValidateBody(req);

    if (path === 'request_upload') {
      return res.status(200).json(await requestUpload(ctx, req, body));
    }
    if (path === 'finalize_upload') {
      return res.status(200).json(await finalizeUpload(ctx, req, body));
    }
    if (path === 'delete_document') {
      return res.status(200).json(await deleteDocument(ctx, req, body));
    }
  }

  throw new SecurityError('Invalid action', 404);
}

async function requestUpload(ctx, req, body) {
  if (!isPlainObject(body) || !hasOnlyKeys(body, [
    'employer_id',
    'document_type',
    'filename',
    'mime_type',
    'byte_size'
  ]) || !isUuid(body.employer_id) ||
    !DOCUMENT_TYPES.has(body.document_type) ||
    typeof body.filename !== 'string' || !FILENAME_PATTERN.test(body.filename) ||
    !MIME_TYPES.has(body.mime_type) ||
    !Number.isInteger(body.byte_size) || body.byte_size < 1 || body.byte_size > MAX_FILE_SIZE) {
    throw new SecurityError('The verification document details are invalid.', 400);
  }

  const { data, error } = await supabase.rpc('create_career_hub_employer_document_upload', {
    p_user_id: ctx.userId,
    p_employer_id: body.employer_id,
    p_document_type: body.document_type,
    p_filename: body.filename,
    p_mime_type: body.mime_type,
    p_byte_size: body.byte_size
  });

  if (error || !data?.document_id || !data?.storage_path) {
    handleRpcError(error, 'create_upload');
  }

  const { data: signedUpload, error: signedError } = await supabase.storage
    .from(BUCKET)
    .createSignedUploadUrl(data.storage_path, { upsert: false });

  if (signedError || !signedUpload?.token) {
    await supabase.rpc('delete_career_hub_employer_document', {
      p_user_id: ctx.userId,
      p_document_id: data.document_id
    });
    throw new SecurityError('A secure upload session could not be created.', 503);
  }

  await recordDocumentAction(ctx, req, 'career_hub_employer_document_upload_requested', data.document_id, {
    employer_id: body.employer_id,
    document_type: body.document_type,
    mime_type: body.mime_type,
    byte_size: body.byte_size
  });

  return {
    document_id: data.document_id,
    upload: {
      url: signedUpload.signedUrl,
      method: 'PUT',
      content_type: body.mime_type,
      expires_in: UPLOAD_URL_TTL
    }
  };
}

async function finalizeUpload(ctx, req, body) {
  if (!isPlainObject(body) || !hasOnlyKeys(body, ['document_id']) || !isUuid(body.document_id)) {
    throw new SecurityError('Invalid document reference.', 400);
  }

  const document = await getOwnedDocument(ctx.userId, body.document_id);
  if (document.status !== 'pending_upload') {
    throw new SecurityError('This document is not awaiting upload confirmation.', 409);
  }

  const { data: file, error: downloadError } = await supabase.storage
    .from(BUCKET)
    .download(document.storage_path);

  if (downloadError || !file || typeof file.arrayBuffer !== 'function') {
    throw new SecurityError('The uploaded document could not be verified.', 409);
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const signatureValid = verifyDocumentSignature(bytes, document.mime_type);

  const { data, error } = await supabase.rpc('finalize_career_hub_employer_document_upload', {
    p_user_id: ctx.userId,
    p_document_id: document.id,
    p_actual_mime_type: signatureValid ? document.mime_type : null,
    p_actual_byte_size: bytes.length,
    p_signature_valid: signatureValid
  });

  if (error) handleRpcError(error, 'finalize_upload');

  if (!data?.success) {
    await supabase.storage.from(BUCKET).remove([document.storage_path]);
    await recordDocumentAction(ctx, req, 'career_hub_employer_document_rejected', document.id, {
      reason: 'server_side_file_validation_failed'
    });
    throw new SecurityError('The uploaded file does not match its declared format or size.', 400);
  }

  await recordDocumentAction(ctx, req, 'career_hub_employer_document_uploaded', document.id, {
    employer_id: document.employer_id,
    document_type: document.document_type,
    byte_size: bytes.length,
    scan_status: 'pending'
  });

  return data;
}

async function createDownloadUrl(ctx, req, documentId) {
  const document = await getOwnedDocument(ctx.userId, documentId);
  if (!['uploaded', 'approved', 'rejected'].includes(document.status) || document.scan_status === 'infected') {
    throw new SecurityError('This document is not available for download.', 404);
  }

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(document.storage_path, DOWNLOAD_URL_TTL, { download: true });

  if (error || !data?.signedUrl) {
    throw new SecurityError('A secure download session could not be created.', 503);
  }

  await recordDocumentAction(ctx, req, 'career_hub_employer_document_accessed', document.id, {
    employer_id: document.employer_id,
    document_type: document.document_type,
    expires_in: DOWNLOAD_URL_TTL
  });

  return { document_id: document.id, download_url: data.signedUrl, expires_in: DOWNLOAD_URL_TTL };
}

async function deleteDocument(ctx, req, body) {
  if (!isPlainObject(body) || !hasOnlyKeys(body, ['document_id']) || !isUuid(body.document_id)) {
    throw new SecurityError('Invalid document reference.', 400);
  }

  const { data, error } = await supabase.rpc('delete_career_hub_employer_document', {
    p_user_id: ctx.userId,
    p_document_id: body.document_id
  });
  if (error) handleRpcError(error, 'delete_document');

  const { error: storageError } = await supabase.storage.from(BUCKET).remove([data.storage_path]);
  if (storageError) {
    console.error('[CAREER_HUB_EMPLOYER_DOCUMENT_STORAGE_DELETE]', JSON.stringify({
      code: storageError.statusCode || null
    }));
  }

  await recordDocumentAction(ctx, req, 'career_hub_employer_document_deleted', body.document_id, {});
  return { success: true, status: 'deleted' };
}

async function getOwnedDocument(userId, documentId) {
  const { data, error } = await supabase.rpc('get_career_hub_employer_document', {
    p_user_id: userId,
    p_document_id: documentId
  });

  if (error) handleRpcError(error, 'get_document');
  return data;
}

function verifyDocumentSignature(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return false;
  if (mimeType === 'application/pdf') return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  if (mimeType === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimeType === 'image/png') return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
  if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b &&
      buffer[2] === 0x03 && buffer[3] === 0x04 && buffer.includes(Buffer.from('word/document.xml'));
  }
  return false;
}

async function enforceLimit(req, ctx, action) {
  const allowed = await rateLimiter.check(ctx.fingerprint || getClientIp(req), ctx.userId, action);
  if (!allowed) throw new SecurityError('Too many requests. Please try again shortly.', 429);
}

async function recordDocumentAction(ctx, req, action, documentId, metadata) {
  await auditLog({
    actorId: ctx.userId,
    actorRole: 'user',
    action,
    targetType: 'career_hub_employer_document',
    targetId: documentId,
    ip: getClientIp(req),
    metadata: { service: 'career_hub', ...metadata }
  });
}

function handleRpcError(error, operation) {
  const code = error?.code || null;
  console.error('[CAREER_HUB_EMPLOYER_DOCUMENT]', JSON.stringify({ operation, code }));
  if (code === '42501') throw new SecurityError('This document action is not permitted.', 403);
  if (code === 'P0002') throw new SecurityError('Document not found.', 404);
  if (['22023','23502','23503','23505','23514','22P02'].includes(code)) {
    throw new SecurityError('The document details are invalid or conflict with an existing record.', 400);
  }
  throw new SecurityError('The document operation could not be completed.', 503);
}

function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOnlyKeys(value, allowed) {
  return Object.keys(value).every(key => allowed.includes(key));
}
