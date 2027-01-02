import { supabase } from './core.js';
import { SecurityError } from './security-middleware.js';

const SITE_ORIGIN = 'https://aliver-biopharma.vercel.app';

const PUBLIC_ROUTES = [
  '/',
  '/about',
  '/contact',
  '/faq',
  '/blog',
  '/resources',
  '/tutors',
  '/donate',
  '/advertise',
  '/subscriptions',
  '/terms',
  '/privacy'
];

function escapeXml(value) {
  return String(value ?? '').replace(/[<>&'"]/g, (character) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    "'": '&apos;',
    '"': '&quot;'
  })[character]);
}

function sendText(res, contentType, body, cacheSeconds = 300) {
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', `public, s-maxage=${cacheSeconds}, stale-while-revalidate=${cacheSeconds * 2}`);
  return res.status(200).send(body);
}

export async function handler(req, res, path) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    throw new SecurityError('Method not allowed', 405);
  }

  if (path === 'robots') {
    const body = [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /dashboard',
      'Disallow: /profile',
      'Disallow: /onboarding',
      'Disallow: /learning/',
      'Disallow: /notes',
      'Disallow: /pdfs',
      'Disallow: /flashcards',
      'Disallow: /recall',
      'Disallow: /question-bank',
      'Disallow: /quiz',
      'Disallow: /past-papers',
      'Disallow: /glossary',
      'Disallow: /curriculum',
      'Disallow: /classroom',
      'Disallow: /challenges',
      'Disallow: /clinical-simulations',
      'Disallow: /referrals',
      'Disallow: /community',
      'Disallow: /c/',
      'Disallow: /tutor/apply',
      'Disallow: /resources/',
      'Allow: /resources/preview/',
      'Disallow: /login',
      'Disallow: /register',
      'Disallow: /career-hub/',
      'Disallow: /tutor/dashboard',
      `Sitemap: ${SITE_ORIGIN}/sitemap.xml`
    ].join('\n');
    return sendText(res, 'text/plain; charset=utf-8', body, 3600);
  }

  if (path !== 'sitemap') {
    throw new SecurityError('Invalid action', 404);
  }

  const { data: articles, error } = await supabase
    .from('articles')
    .select('slug, published_at')
    .eq('status', 'published')
    .is('unit_id', null)
    .not('slug', 'is', null)
    .order('published_at', { ascending: false })
    .limit(5000);

  if (error) throw new SecurityError('Failed to generate sitemap', 500);

  const staticEntries = PUBLIC_ROUTES.map((route) => ({
    url: `${SITE_ORIGIN}${route}`,
    changefreq: route === '/' ? 'daily' : route === '/blog' ? 'daily' : 'monthly',
    priority: route === '/' ? '1.0' : route === '/blog' ? '0.9' : '0.6'
  }));

  const articleEntries = (articles || []).filter((article) => article.slug).map((article) => ({
    url: `${SITE_ORIGIN}/blog/${encodeURIComponent(article.slug)}`,
    lastmod: article.published_at,
    changefreq: 'monthly',
    priority: '0.7'
  }));

  const entries = [...staticEntries, ...articleEntries].map((entry) => {
    const lastmod = entry.lastmod && !Number.isNaN(Date.parse(entry.lastmod))
      ? `<lastmod>${new Date(entry.lastmod).toISOString()}</lastmod>`
      : '';
    return `<url><loc>${escapeXml(entry.url)}</loc>${lastmod}<changefreq>${entry.changefreq}</changefreq><priority>${entry.priority}</priority></url>`;
  }).join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</urlset>`;
  return sendText(res, 'application/xml; charset=utf-8', xml, 300);
}
