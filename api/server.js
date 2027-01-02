 import { passGate, gatemanErrorResponse } from '../lib/gateman.js';
import { getVagueErrorMessage } from '../lib/threat-shield.js';
import { startRequestTelemetry } from '../lib/observability.js';

const MODULE_MAP = {
  auth: () => import('../lib/auth.js'),
  onboarding: () => import('../lib/onboarding.js'),
  admin: () => import('../lib/admin.js'),
  security: () => import('../lib/security-center.js'),
  chat: () => import('../lib/chat.js'),
  'ai-assistant': () => import('../lib/ai-assistant.js'),
  classroom: () => import('../lib/classroom.js'),
  community: () => import('../lib/community.js'),
  contact: () => import('../lib/contact.js'),
  content: () => import('../lib/content.js'),
  'secure-navigation': () => import('../lib/secure-navigation.js'),
  'content-guide-images': () => import('../lib/content-guide.js'),
  curriculum: () => import('../lib/curriculum.js'),
  'curriculum-navigation': () => import('../lib/curriculum-navigation.js'),
  'guest-previews': () => import('../lib/guest-previews.js'),
  flashcards: () => import('../lib/flashcards.js'),
  glossary: () => import('../lib/glossary.js'),
  institutions: () => import('../lib/institutions.js'),
  interactions: () => import('../lib/interactions.js'),
  analytics: () => import('../lib/analytics.js'),
  lab: () => import('../lib/lab.js'),
  notes: () => import('../lib/notes.js'),
  'note-learning': () => import('../lib/note-learning.js'),
  'past-papers': () => import('../lib/past-papers.js'),
  'payments-escrow': () => import('../lib/payments-escrow.js'),
  platform: () => import('../lib/platform.js'),
  testimonials: () => import('../lib/testimonials.js'),
  premium: () => import('../lib/premium.js'),
  profile: () => import('../lib/profile.js'),
  'profile-picture': () => import('../lib/profile-picture.js'),
  quiz: () => import('../lib/quiz.js'),
  dashboard: () => import('../lib/dashboard.js'),
  recall: () => import('../lib/recall.js'),
  resources: () => import('../lib/resources.js'),
  resume: () => import('../lib/resume.js'),
  search: () => import('../lib/search.js'),
  'site-sections': () => import('../lib/site.js'),
  'trust-safety': () => import('../lib/trust-safety.js'),
  upload: () => import('../lib/upload.js'),
  tutors: () => import('../lib/tutors.js'),
  articles: () => import('../lib/articles.js'),
  'pdf-resources': () => import('../lib/pdf-resources.js'),
  subscriptions: () => import('../lib/subscriptions.js'),
  ads: () => import('../lib/ads.js'),
  donations: () => import('../lib/donations.js'),
  authorization: () => import('../lib/authorization.js'),
  'dynamic-actions': () => import('../lib/dynamic-actions.js'),
  'dynamic-actions-admin': () => import('../lib/dynamic-actions-admin.js'),
  'cookie-consent': () => import('../lib/cookie-consent.js'),
  'career-hub': () => import('../lib/career-hub.js'),
  'career-hub-admin': () => import('../lib/career-hub-admin.js'),
  'career-hub-documents': () => import('../lib/career-hub-documents.js'),
  'career-hub-employers': () => import('../lib/career-hub-employers.js'),
  'career-hub-registry': () => import('../lib/career-hub-registry.js'),
  'career-hub-employer-documents': () => import('../lib/career-hub-employer-documents.js'),
  'career-hub-opportunities': () => import('../lib/career-hub-opportunities.js'),
  maintenance: () => import('../lib/maintenance.js'),
  seo: () => import('../lib/seo.js')
};

const CACHE_TTL_SECONDS = {
  'platform:sections': 300,
  'site-sections:get_all_site_sections': 300,
  'subscriptions:plans': 300,
  'interactions:get_public_stats': 120,
  'maintenance:status': 15,
  'seo:sitemap': 300,
  'seo:robots': 3600
};

function applyCachePolicy(req, res, moduleName, path) {
  if (req.method !== 'GET') return;
  const ttl = CACHE_TTL_SECONDS[`${moduleName}:${path}`];
  if (!ttl) return;
  const anonymous = !req.headers.authorization && !req.headers.cookie;
  if (anonymous) {
    res.setHeader('Cache-Control', `public, s-maxage=${ttl}, stale-while-revalidate=${ttl * 2}`);
    return;
  }
  res.setHeader('Cache-Control', `private, max-age=${Math.min(ttl, 30)}, stale-while-revalidate=60`);
}

export default async function handler(req, res) {
  const moduleName = req.query?.module;
  const path = req.query?.path;
  const telemetry = startRequestTelemetry(req, res, { module: moduleName, path });

  res.setHeader('Cache-Control', 'no-store');

  if (moduleName === 'ping') {
    res.status(204).end();
    return;
  }

  const importFn = moduleName ? MODULE_MAP[moduleName] : null;

  if (moduleName === 'subscriptions' && path === 'nowpayments_ipn' && req.method === 'POST') {
    try {
      const mod = await importFn();
      const handlerResult = await mod.handler(req, res, path, null);
      if (!res.writableEnded && handlerResult !== true) {
        res.status(405).json({ error: 'Method not allowed' });
      }
    } catch (err) {
      console.error('[NOWPAYMENTS_IPN_ERROR]', err?.message || 'Webhook processing failed');
      if (!res.writableEnded) {
        res.status(err?.statusCode || 500).json({ error: 'Payment notification processing failed.' });
      }
    }
    return;
  }

  if (!importFn) {
    const ctx = await passGate(req, res, moduleName, path);
    if (!ctx) return;
    return res.status(404).json({ error: getVagueErrorMessage() });
  }

  if (moduleName === 'public-api') {
    let mod;
    try {
      mod = await importFn();
      const handlerResult = await mod.handler(req, res, path);
      if (!res.writableEnded && handlerResult !== true) res.status(405).json({ error: 'Method not allowed' });
    } catch (err) {
      console.error('[PUBLIC API ERROR]', err);
      if (!res.writableEnded) res.status(err?.statusCode || 500).json({ error: err?.message || 'Request failed' });
    }
    return;
  }

  const modulePromise = importFn().then(
    (loaded) => ({ loaded }),
    (importErr) => ({ importErr })
  );

  const ctx = await passGate(req, res, moduleName, path);
  if (!ctx) return;

  const { loaded: mod, importErr } = await modulePromise;
  if (importErr) {
    console.error(`[IMPORT ERROR] ${moduleName}`, importErr.message);
    return res.status(500).json({ error: getVagueErrorMessage() });
  }

  applyCachePolicy(req, res, moduleName, path);

  try {
    if (mod.setContext) await mod.setContext(ctx);
    const handlerResult = await mod.handler(req, res, path, ctx);
    if (!res.writableEnded && handlerResult !== true) {
      res.status(405).json({ error: getVagueErrorMessage() });
    }
  } catch (err) {
    await gatemanErrorResponse(res, err, moduleName, path, ctx);
  }
}
