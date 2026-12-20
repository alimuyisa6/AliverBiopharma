import PDFDocument from 'pdfkit';

const GREEK_NAMES = {
  'Α':'Alpha','Β':'Beta','Γ':'Gamma','Δ':'Delta','Ε':'Epsilon','Ζ':'Zeta','Η':'Eta','Θ':'Theta','Ι':'Iota','Κ':'Kappa','Λ':'Lambda','Μ':'Mu','Ν':'Nu','Ξ':'Xi','Ο':'Omicron','Π':'Pi','Ρ':'Rho','Σ':'Sigma','Τ':'Tau','Υ':'Upsilon','Φ':'Phi','Χ':'Chi','Ψ':'Psi','Ω':'Omega',
  'α':'alpha','β':'beta','γ':'gamma','δ':'delta','ε':'epsilon','ζ':'zeta','η':'eta','θ':'theta','ι':'iota','κ':'kappa','λ':'lambda','μ':'mu','ν':'nu','ξ':'xi','ο':'omicron','π':'pi','ρ':'rho','σ':'sigma','ς':'sigma','τ':'tau','υ':'upsilon','φ':'phi','χ':'chi','ψ':'psi','ω':'omega'
};

function decodeCodePoint(value, radix = 10) {
  const point = parseInt(value, radix);
  if (!Number.isInteger(point) || point < 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return ' ';
  return String.fromCodePoint(point);
}

function decodeEntities(value) {
  return String(value || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&hellip;/gi, '…')
    .replace(/&lsquo;|&rsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&copy;/gi, '©')
    .replace(/&reg;/gi, '®')
    .replace(/&deg;/gi, '°')
    .replace(/&plusmn;/gi, '±')
    .replace(/&times;/gi, '×')
    .replace(/&divide;/gi, '÷')
    .replace(/&le;/gi, '≤')
    .replace(/&ge;/gi, '≥')
    .replace(/&ne;/gi, '≠')
    .replace(/&rarr;/gi, '→')
    .replace(/&larr;/gi, '←')
    .replace(/&alpha;/gi, 'α')
    .replace(/&beta;/gi, 'β')
    .replace(/&gamma;/gi, 'γ')
    .replace(/&delta;/gi, 'δ')
    .replace(/&#(\d+);/g, (_, code) => decodeCodePoint(code))
    .replace(/&#x([\da-f]+);/gi, (_, code) => decodeCodePoint(code, 16));
}

export function extractPlainText(html) {
  return decodeEntities(String(html || '')
    .replace(/<(script|style|svg|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(td|th)>/gi, ' ')
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote|pre)>/gi, '\n')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizeSelectionText(value) {
  return String(value || '').normalize('NFKC').toLowerCase().replace(/[\s\u00a0]+/g, ' ').trim();
}

export function isSelectionMarkupConsistent(selectedHtml, selectedText) {
  const markupText = normalizeSelectionText(extractPlainText(selectedHtml));
  const selectionText = normalizeSelectionText(selectedText);
  return Boolean(selectionText) && markupText === selectionText;
}

function toPdfText(value) {
  return String(value || '')
    .replace(/[Α-Ωα-ω]/g, (character) => GREEK_NAMES[character] || character)
    .replace(/×/g, ' x ')
    .replace(/÷/g, ' / ')
    .replace(/≤/g, ' <= ')
    .replace(/≥/g, ' >= ')
    .replace(/≠/g, ' != ')
    .replace(/≈/g, ' approximately ')
    .replace(/±/g, ' +/- ')
    .replace(/→/g, ' -> ')
    .replace(/←/g, ' <- ')
    .replace(/°/g, ' degrees')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (character) => '^' + '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(character))
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (character) => '_' + '₀₁₂₃₄₅₆₇₈₉'.indexOf(character))
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function getBlocks(html) {
  const source = String(html || '').replace(/<(script|style|svg|noscript)[^>]*>[\s\S]*?<\/\1>/gi, '');
  const blocks = [];
  const pattern = /<(h[1-6]|p|li|blockquote|pre|tr)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match;
  while ((match = pattern.exec(source))) {
    const tag = match[1].toLowerCase();
    const content = match[2];
    const cells = tag === 'tr'
      ? [...content.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) => extractPlainText(cell[1]))
      : null;
    const text = cells?.length ? cells.join('  |  ') : extractPlainText(content);
    if (!text) continue;
    blocks.push({
      type: tag[0] === 'h' ? 'heading' : tag === 'li' ? 'list' : tag === 'blockquote' ? 'quote' : tag === 'pre' ? 'code' : tag === 'tr' ? 'tableRow' : 'paragraph',
      level: tag[0] === 'h' ? Number(tag.slice(1)) : 0,
      text
    });
  }
  if (!blocks.length) {
    const text = extractPlainText(source);
    if (text) blocks.push({ type: 'paragraph', text });
  }
  return blocks;
}

export async function generateNoteSelectionPdf({ noteTitle, unitTitle, selectedHtml, selectedText }) {
  const text = String(selectedText || '').trim();
  let blocks = getBlocks(selectedHtml);
  if (!text || text.length > 30000 || !blocks.length) {
    const error = new Error('Select a shorter passage and try again.');
    error.statusCode = 400;
    throw error;
  }

  const renderedText = normalizeSelectionText(blocks.map((block) => block.text).join(' '));
  if (renderedText !== normalizeSelectionText(text)) {
    blocks = [{ type: 'paragraph', text }];
  }

  const title = 'Selected passage';
  const sourceTitle = toPdfText(String(noteTitle || 'Learning notes'));
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 76, right: 58, bottom: 68, left: 58 },
    bufferPages: true,
    info: { Title: title, Author: 'AliverBiopharm', Subject: 'Selected extract from ' + sourceTitle }
  });
  const chunks = [];
  const watermark = () => {
    const previousY = doc.y;
    doc.save();
    doc.fillColor('#2457a6').fillOpacity(0.055).font('Helvetica-Bold').fontSize(38);
    doc.rotate(-32, { origin: [300, 420] });
    doc.text('AliverBiopharm', 72, 390, { width: 450, align: 'center', lineBreak: false });
    doc.restore();
    doc.y = previousY;
  };

  watermark();
  doc.on('pageAdded', watermark);
  doc.fillColor('#2457a6').font('Helvetica-Bold').fontSize(10).text('ALIVERBIOPHARM', { characterSpacing: 1 });
  doc.moveDown(1);
  doc.strokeColor('#d8e7f2').moveTo(58, doc.y).lineTo(537, doc.y).stroke();
  doc.moveDown(1);
  doc.fillColor('#202b3b').font('Helvetica-Bold').fontSize(22).text(title, { width: 479, lineGap: 4 });
  doc.moveDown(0.45);
  doc.fillColor('#64748b').font('Helvetica').fontSize(9).text('From: ' + sourceTitle, { width: 479 });
  doc.moveDown(0.35);

  const unitLabel = typeof unitTitle === 'string' ? unitTitle : unitTitle?.full_title || unitTitle?.unit_name || '';
  if (unitLabel) {
    doc.fillColor('#64748b').font('Helvetica').fontSize(9).text(toPdfText(unitLabel), { width: 479 });
    doc.moveDown(0.45);
  }

  doc.strokeColor('#d8e7f2').moveTo(58, doc.y).lineTo(537, doc.y).stroke();
  doc.moveDown(1);

  for (const block of blocks) {
    const blockText = toPdfText(block.text);
    if (block.type === 'heading') {
      doc.moveDown(0.4);
      doc.fillColor('#2457a6').font('Helvetica-Bold').fontSize(block.level <= 2 ? 16 : 13).text(blockText, { width: 479, lineGap: 2 });
      doc.moveDown(0.35);
      continue;
    }
    if (block.type === 'list') {
      doc.fillColor('#273449').font('Helvetica').fontSize(10.5).text('•  ' + blockText, { width: 465, indent: 8, lineGap: 4 });
      continue;
    }
    if (block.type === 'quote') {
      doc.fillColor('#475569').font('Helvetica-Oblique').fontSize(10.5).text(blockText, { width: 455, indent: 12, lineGap: 4 });
      doc.moveDown(0.5);
      continue;
    }
    if (block.type === 'code') {
      doc.fillColor('#334155').font('Courier').fontSize(9).text(blockText, { width: 465, lineGap: 3 });
      doc.moveDown(0.5);
      continue;
    }
    if (block.type === 'tableRow') {
      doc.fillColor('#273449').font('Helvetica').fontSize(9.5).text(blockText, { width: 479, lineGap: 3 });
      doc.moveDown(0.2);
      continue;
    }
    doc.fillColor('#273449').font('Helvetica').fontSize(10.5).text(blockText, { width: 479, lineGap: 5, paragraphGap: 7 });
    doc.moveDown(0.3);
  }

  const generatedDate = new Intl.DateTimeFormat('en-UG', { dateStyle: 'long' }).format(new Date());
  const range = doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index += 1) {
    doc.switchToPage(index);
    const previousY = doc.y;
    const previousBottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 24;
    doc.save();
    doc.strokeColor('#e2e8f0').moveTo(58, 774).lineTo(537, 774).stroke();
    doc.fillColor('#64748b').font('Helvetica').fontSize(8).text('AliverBiopharm · Selected notes · ' + generatedDate, 58, 783, { width: 380, lineBreak: false });
    doc.text('Page ' + (index + 1), 450, 783, { width: 87, align: 'right', lineBreak: false });
    doc.restore();
    doc.page.margins.bottom = previousBottomMargin;
    doc.y = previousY;
  }

  doc.on('data', (chunk) => chunks.push(chunk));
  const done = new Promise((resolve, reject) => {
    doc.on('end', resolve);
    doc.on('error', reject);
  });
  doc.end();
  await done;
  return Buffer.concat(chunks);
}
