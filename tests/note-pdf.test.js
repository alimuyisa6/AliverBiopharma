import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractPlainText,
  normalizeSelectionText,
  isSelectionMarkupConsistent,
  generateNoteSelectionPdf
} from '../lib/note-pdf.js';

test('extractPlainText preserves paragraph boundaries and decodes named and numeric entities', () => {
  assert.equal(
    extractPlainText('<h2>Cell structure</h2><p>The cell &amp; its membrane &#945; &#x03B2; &alpha; &rarr; transport.</p>'),
    'Cell structure\nThe cell & its membrane α β α → transport.'
  );
  assert.equal(extractPlainText('<p>Invalid entity &#99999999; remains safe.</p>'), 'Invalid entity remains safe.');
});

test('normalizeSelectionText ignores whitespace and case differences', () => {
  assert.equal(normalizeSelectionText('DNA\nReplication'), normalizeSelectionText('dna replication'));
});

test('selection markup must contain exactly the selected text', () => {
  assert.equal(
    isSelectionMarkupConsistent('<p>Cell membrane controls transport.</p>', 'Cell membrane controls transport.'),
    true
  );
  assert.equal(
    isSelectionMarkupConsistent('<p>Cell membrane controls transport. Injected text.</p>', 'Cell membrane controls transport.'),
    false
  );
});

test('generateNoteSelectionPdf returns a valid PDF for scientific text and tables', async () => {
  const pdf = await generateNoteSelectionPdf({
    noteTitle: 'Cell Biology',
    unitTitle: { full_title: 'Introduction to Biology' },
    selectedHtml: '<h2>Cell membrane</h2><p>The cell membrane controls movement of substances into and out of the cell. Alpha (α) particles carry a positive charge.</p><ul><li>It is selectively permeable.</li></ul><table><tr><th>Substance</th><th>Movement</th></tr><tr><td>Oxygen</td><td>Diffusion</td></tr></table>',
    selectedText: 'Cell membrane The cell membrane controls movement of substances into and out of the cell. Alpha (α) particles carry a positive charge. It is selectively permeable. Substance Movement Oxygen Diffusion'
  });
  assert.ok(Buffer.isBuffer(pdf));
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
  assert.ok(pdf.length > 1000);
});
