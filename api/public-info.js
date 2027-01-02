import { readFile } from 'node:fs/promises';
import { getPublicInfoPage } from '../lib/site.js';

const SITE_ORIGIN = 'https://aliver-biopharma.vercel.app';
const ALLOWED_PAGES = new Set(['about', 'terms', 'privacy', 'faq']);

function escapeAttribute(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function setHeaders(res, cacheSeconds = 300) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', `public, s-maxage=${cacheSeconds}, stale-while-revalidate=600`);
}

function renderShell(template, page, section) {
  const title = `${page.title} | AliverBiopharm`;
  const canonical = `${SITE_ORIGIN}/${section}`;
  const description = page.description || '';
  const navigation = [
    ['Home', '/'], ['About', '/about'], ['Resources', '/resources'],
    ['Tutors', '/tutors'], ['Contact', '/contact']
  ].map(([label, href]) => `<a href="${href}" class="text-sm font-semibold text-white no-underline hover:underline">${label}</a>`).join('');

  const shell = `<div class="min-h-screen flex flex-col bg-background text-text">
    <header class="w-full border-b border-primary-800 bg-primary text-white">
      <div class="mx-auto flex min-h-[68px] w-full max-w-7xl items-center justify-between gap-4 px-4 sm:min-h-[76px] sm:px-6">
        <a href="/" class="text-lg font-extrabold tracking-tight text-white no-underline">AliverBiopharm</a>
        <nav aria-label="Main navigation" class="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">${navigation}</nav>
      </div>
    </header>
    ${page.html}
    <footer class="mt-auto border-t border-primary-800 bg-primary px-5 py-8 text-white">
      <div class="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 text-sm">
        <span>© ${new Date().getFullYear()} AliverBiopharm</span>
        <nav aria-label="Legal navigation" class="flex flex-wrap gap-4">
          <a class="text-white underline underline-offset-4" href="/about">About</a>
          <a class="text-white underline underline-offset-4" href="/terms">Terms</a>
          <a class="text-white underline underline-offset-4" href="/privacy">Privacy</a>
          <a class="text-white underline underline-offset-4" href="/contact">Contact</a>
        </nav>
      </div>
    </footer>
  </div>`;

  const structuredData = JSON.stringify(page.structuredData || {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    description,
    url: canonical,
    isPartOf: { '@type': 'WebSite', name: 'AliverBiopharm', url: SITE_ORIGIN }
  }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  const headTags = [
    [/<meta\\s+name=["']description["'][^>]*>/i, `<meta name="description" content="${escapeAttribute(description)}">`],
    [/<link\\s+rel=["']canonical["'][^>]*>/i, `<link rel="canonical" href="${canonical}">`],
    [/<meta\\s+property=["']og:title["'][^>]*>/i, `<meta property="og:title" content="${escapeAttribute(title)}">`],
    [/<meta\\s+property=["']og:description["'][^>]*>/i, `<meta property="og:description" content="${escapeAttribute(description)}">`],
    [/<meta\\s+property=["']og:url["'][^>]*>/i, `<meta property="og:url" content="${canonical}">`],
    [/<meta\\s+name=["']twitter:title["'][^>]*>/i, `<meta name="twitter:title" content="${escapeAttribute(title)}">`],
    [/<meta\\s+name=["']twitter:description["'][^>]*>/i, `<meta name="twitter:description" content="${escapeAttribute(description)}">`]
  ];
  let document = template.replace(/<title>[\\s\\S]*?<\\/title>/i, `<title>${escapeAttribute(title)}</title>`);
  const missingTags = [];
  for (const [tagPattern, tag] of headTags) {
    if (tagPattern.test(document)) document = document.replace(tagPattern, tag);
    else missingTags.push(tag);
  }
  document = document.replace('</head>', `${missingTags.join('')}<script type="application/ld+json">${structuredData}</script></head>`);
  return document
    .replace('<div id="root"></div>', `<div id="root">${shell}</div>`)
    .replace(/\s*<link[^>]+rel="modulepreload"[^>]*>/gi, '')
    .replace(/\s*<script[^>]+src="\/js\/bootstrap\.js"[^>]*><\/script>/i, '')
    .replace(/\s*<script[^>]+type="module"[^>]*><\/script>/i, '');
}

export default async function handler(req, res) {
  const section = String(req.query?.section || '').toLowerCase();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).send('Method not allowed');
  }
  if (!ALLOWED_PAGES.has(section)) return res.status(404).send('Page not found');

  try {
    const [template, page] = await Promise.all([
      readFile(new URL('../dist/index.html', import.meta.url), 'utf8'),
      getPublicInfoPage(section)
    ]);
    setHeaders(res);
    const document = renderShell(template, page, section);
    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).send(document);
  } catch (error) {
    console.error('[PUBLIC_INFO_RENDER_ERROR]', error?.message || 'Render failed');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(error?.statusCode || 503).send('This page is temporarily unavailable. Please try again shortly.');
  }
}
