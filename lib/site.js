 import { supabase, getDistributedCache, setDistributedCache, deleteDistributedCache } from './core.js';
import {
  parseAndValidateBody,
  requireAdmin,
  SecurityError,
} from './security-middleware.js';

export async function handler(req, res, path, ctx) {
  if (req.method === 'GET') {
    return handleGet(path, req, res, ctx);
  }
  if (req.method === 'POST') {
    requireAdmin(ctx);
    const body = await parseAndValidateBody(req);
    return handlePost(path, body, res, ctx);
  }
  throw new SecurityError('Method not allowed', 405);
}

async function handleGet(path, req, res, ctx) {
  switch (path) {
    case 'get_all_site_sections': return getAllSiteSections(req, res, ctx);
    case 'get_section_headings':  return getSectionHeadings(req, res, ctx);
    case 'get_info_section':      return getInfoSection(req, res, ctx);
    case 'get_info_section_html': return getInfoSectionHtml(req, res, ctx);
    case 'get_info_sections_list':return getInfoSectionsList(req, res, ctx);
    default: throw new SecurityError('Invalid action', 400);
  }
}

async function handlePost(path, body, res, ctx) {
  switch (path) {
    case 'update_site_section':    return updateSiteSection(body, res);
    case 'update_section_headings':return updateSectionHeadings(body, res);
    case 'update_info_section':    return updateInfoSection(body, res);
    default: throw new SecurityError('Invalid action', 400);
  }
}

async function resolveEffectiveLevelId(req, ctx, providedLevelId) {
  if (providedLevelId) {
    const { data: level } = await supabase
      .from('curriculum_levels')
      .select('id')
      .eq('id', providedLevelId)
      .maybeSingle();
    if (!level) throw new SecurityError('Invalid curriculum level', 400);
    return level.id;
  }

  if (ctx.authenticated && ctx.userId) {
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('active_level_id')
      .eq('user_id', ctx.userId)
      .maybeSingle();
    if (profile?.active_level_id) {
      const { data: level } = await supabase
        .from('curriculum_levels')
        .select('id')
        .eq('id', profile.active_level_id)
        .maybeSingle();
      if (level) return level.id;
    }
  }

  const { data: firstLevel } = await supabase
    .from('curriculum_levels')
    .select('id')
    .order('display_order', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!firstLevel) throw new SecurityError('No curriculum levels found', 500);
  return firstLevel.id;
}

async function getAllSiteSections(req, res, ctx) {
  const explicitLevelId = req.query?.level_id || null;
  const levelId = await resolveEffectiveLevelId(req, ctx, explicitLevelId);
  const cacheKey = explicitLevelId ? `public:site-sections:v1:${levelId}` : null;
  if (cacheKey) {
    const cached = await getDistributedCache(cacheKey);
    if (cached) return res.status(200).json(JSON.parse(cached));
  }
  const { data, error } = await supabase
    .from('platform_sections')
    .select('section_key, content')
    .eq('level_id', levelId)
    .eq('is_active', true);

  if (error) throw new SecurityError('Failed to fetch site sections', 500);

  const result = {};
  (data || []).forEach(row => {
    result[row.section_key] = row.content;
  });
  if (cacheKey) await setDistributedCache(cacheKey, result, 300);
  return res.status(200).json(result);
}

async function getSectionHeadings(req, res, ctx) {
  const levelId = await resolveEffectiveLevelId(req, ctx);
  const { data, error } = await supabase
    .from('platform_sections')
    .select('content')
    .eq('level_id', levelId)
    .eq('section_key', 'section_headings')
    .eq('is_active', true)
    .maybeSingle();

  if (error && error.code !== 'PGRST116') throw new SecurityError('Failed to fetch section headings', 500);
  return res.status(200).json(data?.content || {});
}


function escapePageHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function safePageUrl(value) {
  const url = String(value || '').trim();
  return /^(https?:|mailto:|tel:|\/(?!\/))/i.test(url) ? escapePageHtml(url) : '';
}

function renderParagraphs(value) {
  return String(value || '').split(/\n\s*\n/).filter(Boolean).map(paragraph => `<p>${escapePageHtml(paragraph).replace(/\n/g, '<br>')}</p>`).join('');
}
function renderInfoBlocks(blocks = []) {
  const rows = Array.isArray(blocks) ? blocks.slice(0, 100) : [];
  return rows.map((block) => {
    if (!block || typeof block !== 'object' || Array.isArray(block)) return '';
    const heading = escapePageHtml(block.heading || '');
    const body = renderParagraphs(block.body || block.text || '');
    if (block.type === 'heading') return `<h2>${escapePageHtml(block.text || block.heading)}</h2>`;
    if (block.type === 'text') return `<section class="info-section">${heading ? `<h2>${heading}</h2>` : ''}${body}</section>`;
    if (block.type === 'image') {
      const src = safePageUrl(block.src);
      return src ? `<figure class="info-figure"><img src="${src}" alt="${escapePageHtml(block.alt || '')}" loading="lazy"><figcaption>${escapePageHtml(block.caption || '')}</figcaption></figure>` : '';
    }
    if (block.type === 'list') {
      const items = Array.isArray(block.items) ? block.items.slice(0, 80) : [];
      return `<ul class="info-list">${items.map(item => `<li>${escapePageHtml(item)}</li>`).join('')}</ul>`;
    }
    if (block.type === 'callout') return `<aside class="info-callout">${heading ? `<h2>${heading}</h2>` : ''}${body}</aside>`;
    if (block.type === 'quote') return `<blockquote class="info-quote"><p>${escapePageHtml(block.quote || block.text || '')}</p>${block.attribution ? `<cite>${escapePageHtml(block.attribution)}</cite>` : ''}</blockquote>`;
    if (block.type === 'card') return `<article class="info-card">${block.eyebrow ? `<p class="info-eyebrow">${escapePageHtml(block.eyebrow)}</p>` : ''}${heading ? `<h3>${heading}</h3>` : ''}${body}${renderInfoLink(block.link, block.link_label)}</article>`;
    if (block.type === 'cards') {
      const cards = Array.isArray(block.items) ? block.items.slice(0, 24) : [];
      return `<div class="info-grid">${cards.map(item => renderInfoBlocks([{ ...item, type: 'card' }])).join('')}</div>`;
    }
    if (block.type === 'link') return renderInfoLink(block.url, block.label || block.text);
    if (block.type === 'faq') {
      const items = Array.isArray(block.items) ? block.items.slice(0, 40) : [];
      return `<section class="info-faq">${heading ? `<h2>${heading}</h2>` : ''}${items.map(item => `<details><summary>${escapePageHtml(item.question || '')}</summary>${renderParagraphs(item.answer || '')}</details>`).join('')}</section>`;
    }
    if (block.type === 'cta') {
      const href = safePageUrl(block.url);
      return `<section class="info-cta">${heading ? `<h2>${heading}</h2>` : ''}${body}${href ? `<a href="${href}">${escapePageHtml(block.label || 'Learn more')}</a>` : ''}</section>`;
    }
    if (block.type === 'table') {
      const headers = Array.isArray(block.headers) ? block.headers.slice(0, 20) : [];
      const tableRows = Array.isArray(block.rows) ? block.rows.slice(0, 100) : [];
      return `<div class="info-table-wrap"><table><thead><tr>${headers.map(cell => `<th scope="col">${escapePageHtml(cell)}</th>`).join('')}</tr></thead><tbody>${tableRows.map(row => `<tr>${(Array.isArray(row) ? row.slice(0, 20) : []).map(cell => `<td>${escapePageHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    if (block.type === 'divider') return '<hr class="info-divider">';
    return '';
  }).join('');
}

function renderInfoLink(value, label) {
  const href = safePageUrl(value);
  return href ? `<a class="info-card-link" href="${href}">${escapePageHtml(label || 'Learn more')}</a>` : '';
}

function renderAboutPage(page) {
  const sections = ['mission', 'vision', 'story', 'why_choose_us', 'learning_philosophy', 'founders', 'values', 'commitment_to_quality', 'future', 'legal'];
  const body = sections.filter(key => page[key]).map(key => {
    const section = page[key];
    return `<section><h2>${escapePageHtml(section.heading || key.replace(/_/g, ' '))}</h2>${renderParagraphs(section.content)}</section>`;
  }).join('');
  const team = (page.team || []).map(member => {
    const image = safePageUrl(member.image_url);
    const social = Object.entries(member.social || {}).map(([label, url]) => {
      const href = safePageUrl(url);
      return href ? `<a href="${href}" target="_blank" rel="noopener noreferrer">${escapePageHtml(label)}</a>` : '';
    }).join('');
    return `<article class="info-person">${image ? `<img src="${image}" alt="${escapePageHtml(member.name)}" loading="lazy">` : ''}<h3>${escapePageHtml(member.name)}</h3><p class="info-role">${escapePageHtml(member.role)}</p>${renderParagraphs(member.bio)}<div class="info-links">${social}</div></article>`;
  }).join('');
  const contributors = (page.contributors || []).map(person => {
    const image = safePageUrl(person.image_url);
    return `<article class="info-contributor">${image ? `<img src="${image}" alt="${escapePageHtml(person.name)}" loading="lazy">` : ''}<div><h3>${escapePageHtml(person.name)}</h3><p>${escapePageHtml(person.role)}</p></div></article>`;
  }).join('');
  const faq = page.faq ? `<section><h2>${escapePageHtml(page.faq.heading || 'Frequently asked questions')}</h2>${(page.faq.questions || []).map(item => `<details><summary>${escapePageHtml(item.question)}</summary>${renderParagraphs(item.answer)}</details>`).join('')}</section>` : '';
  const contact = page.contact ? `<aside class="info-callout"><h2>${escapePageHtml(page.contact.heading || 'Contact')}</h2>${renderParagraphs(page.contact.subtext)}${page.contact.email ? `<p><a href="mailto:${escapePageHtml(page.contact.email)}">${escapePageHtml(page.contact.email)}</a></p>` : ''}${page.contact.phone ? `<p><a href="tel:${escapePageHtml(String(page.contact.phone).replace(/[^+\\d]/g, ''))}">${escapePageHtml(page.contact.phone)}</a></p>` : ''}${page.contact.address ? `<p>${escapePageHtml(page.contact.address)}</p>` : ''}</aside>` : '';
  const hero = page.hero ? `<header class="info-hero"><h1>${escapePageHtml(page.hero.heading || page.title || 'About AliverBiopharm')}</h1>${renderParagraphs(page.hero.subtext)}</header>` : '';
  const cta = page.call_to_action ? `<aside class="info-cta"><h2>${escapePageHtml(page.call_to_action.heading || 'Start learning with AliverBiopharm')}</h2>${renderParagraphs(page.call_to_action.content)}${page.call_to_action.button_text ? `<a href="${safePageUrl(page.call_to_action.button_url || '/onboarding')}">${escapePageHtml(page.call_to_action.button_text)}</a>` : ''}</aside>` : '';
  return `${hero}<div class="info-page-content">${!page.hero ? `<h1>${escapePageHtml(page.title || 'About AliverBiopharm')}</h1>` : ''}${body}${team ? `<section><h2>${escapePageHtml(page.team_heading || 'Meet our team')}</h2><div class="info-grid">${team}</div></section>` : ''}${contributors ? `<section><h2>${escapePageHtml(page.contributors_heading || 'Content contributors and reviewers')}</h2><div class="info-grid">${contributors}</div></section>` : ''}${faq}${contact}${cta}</div>`;
}

function renderLegalPage(page) {
  return `<div class="info-page-content"><h1>${escapePageHtml(page.title || 'Legal information')}</h1>${page.description ? renderParagraphs(page.description) : ''}${(page.sections || []).map(section => `<section><h2>${escapePageHtml(section.heading)}</h2>${renderParagraphs(section.content)}</section>`).join('') || renderInfoBlocks(page.content)}</div>`;
}

function renderInfoPageHtml(section, content) {
  const page = content && typeof content === 'object' ? content : {};
  const body = section === 'about' ? renderAboutPage(page) : renderLegalPage(page);
  return `<style>
.info-page{background:#f4f8fc;color:#222132;padding:clamp(2rem,5vw,4.5rem) 1.25rem;min-height:55vh}
.info-page-inner{max-width:64rem;margin:0 auto}
.info-page-content{display:grid;gap:2rem}
.info-page h1{font-size:clamp(2rem,5vw,3.25rem);line-height:1.12;font-weight:800;color:#003294;margin:0 0 1rem}
.info-page h2{font-size:clamp(1.25rem,3vw,1.8rem);line-height:1.25;font-weight:750;color:#003294;margin:0 0 .75rem;text-transform:capitalize}
.info-page h3{font-size:1.05rem;font-weight:700;color:#003294;margin:0 0 .35rem}
.info-page p,.info-page li{font-size:1rem;line-height:1.85;color:#343746;overflow-wrap:anywhere}
.info-page section{display:grid;gap:.75rem;border-bottom:1px solid #dbe4ee;padding-bottom:1.75rem}
.info-page a{color:#075da8;font-weight:650;text-decoration:underline;text-underline-offset:3px;overflow-wrap:anywhere}
.info-page .info-hero{background:#003294;color:white;padding:clamp(2.5rem,7vw,5rem) max(1.25rem,calc((100vw - 64rem)/2));margin:-4.5rem -1.25rem 2rem}
.info-page .info-hero h1,.info-page .info-hero p{color:white;max-width:52rem}
.info-page .info-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:1rem}
.info-page .info-person,.info-page .info-contributor{border:1px solid #dbe4ee;background:white;padding:1rem;border-radius:1rem;min-width:0}
.info-page .info-person img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:.7rem;margin-bottom:.8rem}
.info-page .info-contributor{display:flex;align-items:center;gap:.8rem}
.info-page .info-contributor img{width:3rem;height:3rem;object-fit:cover;border-radius:50%}
.info-page .info-role{font-size:.9rem;color:#5c5b6c;font-weight:650}
.info-page .info-links{display:flex;gap:.75rem;flex-wrap:wrap;margin-top:.6rem}
.info-page details{border:1px solid #dbe4ee;border-radius:.75rem;background:white;padding:1rem}
.info-page summary{font-weight:700;color:#003294;cursor:pointer}
.info-page .info-callout{background:#fff8e8;border:1px solid #ead9a8;border-radius:1rem;padding:1.25rem}
.info-page .info-cta{background:#003294;color:white;padding:1.5rem;border-radius:1.25rem}
.info-page .info-cta h2,.info-page .info-cta p{color:white}
.info-page .info-cta>a{display:inline-flex;margin-top:.75rem;padding:.7rem 1rem;border-radius:.7rem;background:white;color:#003294;text-decoration:none}
.info-page .info-section{display:grid;gap:.75rem}
.info-page .info-figure{margin:0;overflow:hidden;border:1px solid #dbe4ee;border-radius:1rem;background:white}
.info-page .info-figure img{display:block;width:100%;max-height:30rem;object-fit:cover}
.info-page figcaption{padding:.75rem 1rem;color:#5c5b6c;font-size:.875rem}
.info-page .info-list{display:grid;gap:.55rem;padding-left:1.35rem}
.info-page .info-list li{padding-left:.2rem}
.info-page .info-grid{align-items:stretch}
.info-page .info-card{display:flex;flex-direction:column;align-items:flex-start;gap:.65rem;border:1px solid #dbe4ee;border-radius:1rem;background:white;padding:1.25rem;min-width:0;box-shadow:0 8px 24px rgba(0,50,148,.045)}
.info-page .info-card h3{margin:0}
.info-page .info-eyebrow{margin:0;color:#075da8;font-size:.75rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
.info-page .info-card-link{display:inline-flex;margin-top:auto;padding-top:.35rem}
.info-page .info-quote{margin:0;border-left:4px solid #00b2ff;border-radius:0 .9rem .9rem 0;background:#edf7fd;padding:1.25rem 1.5rem}
.info-page .info-quote p{margin:0;color:#003294;font-size:1.1rem;font-weight:650}
.info-page .info-quote cite{display:block;margin-top:.75rem;color:#5c5b6c;font-size:.9rem;font-style:normal}
.info-page .info-faq{display:grid;gap:.75rem}
.info-page .info-faq details{display:grid;gap:.7rem}
.info-page .info-faq summary{line-height:1.5}
.info-page .info-divider{width:100%;border:0;border-top:1px solid #dbe4ee;margin:.5rem 0}
.info-page .info-table-wrap{overflow-x:auto;border:1px solid #dbe4ee;border-radius:.8rem}
.info-page table{border-collapse:collapse;width:100%;background:white}
.info-page th,.info-page td{padding:.75rem;border:1px solid #dbe4ee;text-align:left}
.info-page th{background:#eaf2fa;color:#003294}
</style><main class="info-page"><div class="info-page-inner">${body}</div></main>`;
}

async function getInfoSection(req, res, ctx) {
  const { section } = req.query;
  if (!section) throw new SecurityError('Section name required', 400);

  const levelId = await resolveEffectiveLevelId(req, ctx);
  const { data, error } = await supabase
    .from('platform_sections')
    .select('section_key, content')
    .eq('level_id', levelId)
    .eq('section_key', section)
    .eq('is_active', true)
    .maybeSingle();

  if (error || !data) throw new SecurityError('Section not found', 404);
  return res.status(200).json({ section: data.section_key, ...data.content });
}

async function getInfoSectionHtml(req, res, ctx) {
  const { section } = req.query;
  if (!section) throw new SecurityError('Section name required', 400);

  const levelId = await resolveEffectiveLevelId(req, ctx);
  const { data, error } = await supabase
    .from('platform_sections')
    .select('section_key, content')
    .eq('level_id', levelId)
    .eq('section_key', section)
    .eq('is_active', true)
    .maybeSingle();

  if (error || !data) throw new SecurityError('Section not found', 404);
  const content = data.content && typeof data.content === 'object' ? data.content : {};
  const html = renderInfoPageHtml(section, content);
  res.setHeader('Cache-Control', ctx?.authenticated ? 'private, no-store' : 'public, s-maxage=300, stale-while-revalidate=600');
  return res.status(200).json({
    section: data.section_key,
    title: content.title || (section === 'about' ? 'About AliverBiopharm' : 'Legal information'),
    description: content.description || content.short_description || '',
    html
  });
}

async function getInfoSectionsList(req, res, ctx) {
  const levelId = await resolveEffectiveLevelId(req, ctx);
  const { data, error } = await supabase
    .from('platform_sections')
    .select('section_key, content')
    .eq('level_id', levelId)
    .eq('is_active', true)
    .filter('content->>is_info_section', 'eq', 'true')
    .order('content->>sort_order', { ascending: true });

  if (error) throw new SecurityError('Failed to fetch info sections', 500);

  const sections = (data || []).map(row => ({
    slug: row.section_key,
    title: row.content.title || row.section_key,
    short_description: row.content.short_description || row.content.description || '',
    icon: row.content.icon || 'fa-file-lines',
    category: row.content.category || 'general',
    sort_order: row.content.sort_order || 0,
  }));

  return res.status(200).json(sections);
}

async function updateSiteSection(body, res) {
  const { section, data: sectionData, level_id } = body;
  if (!section) throw new SecurityError('Section name required', 400);

  const effectiveLevel = level_id || await resolveDefaultLevelId();
  const cacheKey = `public:site-sections:v1:${effectiveLevel}`;
  const { data: level } = await supabase
    .from('curriculum_levels')
    .select('id')
    .eq('id', effectiveLevel)
    .maybeSingle();
  if (!level) throw new SecurityError('Invalid level', 400);

  const { data: existing } = await supabase
    .from('platform_sections')
    .select('id')
    .eq('level_id', effectiveLevel)
    .eq('section_key', section)
    .maybeSingle();

  if (existing) {
    await supabase
      .from('platform_sections')
      .update({ content: sectionData, updated_at: new Date().toISOString() })
      .eq('id', existing.id);
  } else {
    await supabase
      .from('platform_sections')
      .insert({
        level_id: effectiveLevel,
        section_key: section,
        content: sectionData,
        is_active: true,
      });
  }

  await deleteDistributedCache(cacheKey);
  return res.status(200).json({ success: true });
}

async function updateSectionHeadings(body, res) {
  const { headings, level_id } = body;
  if (!headings) throw new SecurityError('Headings required', 400);

  const effectiveLevel = level_id || await resolveDefaultLevelId();
  const cacheKey = `public:site-sections:v1:${effectiveLevel}`;
  const { data: level } = await supabase
    .from('curriculum_levels')
    .select('id')
    .eq('id', effectiveLevel)
    .maybeSingle();
  if (!level) throw new SecurityError('Invalid level', 400);

  const { data: existing } = await supabase
    .from('platform_sections')
    .select('id')
    .eq('level_id', effectiveLevel)
    .eq('section_key', 'section_headings')
    .maybeSingle();

  if (existing) {
    await supabase
      .from('platform_sections')
      .update({ content: headings, updated_at: new Date().toISOString() })
      .eq('id', existing.id);
  } else {
    await supabase
      .from('platform_sections')
      .insert({
        level_id: effectiveLevel,
        section_key: 'section_headings',
        content: headings,
        is_active: true,
      });
  }

  await deleteDistributedCache(cacheKey);
  return res.status(200).json({ success: true });
}

async function updateInfoSection(body, res) {
  const {
    section,
    title,
    short_description,
    description,
    icon,
    category,
    content,
    sort_order,
    level_id,
  } = body;

  if (!section) throw new SecurityError('Section name required', 400);

  const effectiveLevel = level_id || await resolveDefaultLevelId();
  const cacheKey = `public:site-sections:v1:${effectiveLevel}`;
  const { data: level } = await supabase
    .from('curriculum_levels')
    .select('id')
    .eq('id', effectiveLevel)
    .maybeSingle();
  if (!level) throw new SecurityError('Invalid level', 400);

  const sectionContent = {
    is_info_section: true,
    title: title || section,
    short_description: short_description || '',
    description: description || '',
    icon: icon || 'fa-file-lines',
    category: category || 'general',
    content: content || [],
    sort_order: sort_order || 0,
  };

  const { data: existing } = await supabase
    .from('platform_sections')
    .select('id')
    .eq('level_id', effectiveLevel)
    .eq('section_key', section)
    .maybeSingle();

  if (existing) {
    await supabase
      .from('platform_sections')
      .update({ content: sectionContent, updated_at: new Date().toISOString() })
      .eq('id', existing.id);
  } else {
    await supabase
      .from('platform_sections')
      .insert({
        level_id: effectiveLevel,
        section_key: section,
        content: sectionContent,
        is_active: true,
      });
  }

  await deleteDistributedCache(cacheKey);
  return res.status(200).json({ success: true });
}

async function resolveDefaultLevelId() {
  const { data: firstLevel } = await supabase
    .from('curriculum_levels')
    .select('id')
    .order('display_order', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!firstLevel) throw new SecurityError('No curriculum levels found', 500);
  return firstLevel.id;
}
