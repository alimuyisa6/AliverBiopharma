import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPlainText, normalizeSelectionText, generateNoteSelectionPdf } from '../lib/note-pdf.js';

test('extractPlainText keeps paragraph boundaries and decodes entities', () => {
  assert.equal(extractPlainText('<h2>Cell structure</h2><p>The cell &amp; its membrane.</p>'), 'Cell structure\nThe cell & its membrane.');
});

test('normalizeSelectionText ignores whitespace and case differences', () => {
  assert.equal(normalizeSelectionText('DNA\nReplication'), normalizeSelectionText('dna replication'));
});

test('generateNoteSelectionPdf returns a valid PDF document', async () => {
  const pdf = await generateNoteSelectionPdf({
    noteTitle: 'Cell Biology',
    unitTitle: 'Introduction to Biology',
    selectedHtml: '<h2>Cell membrane</h2><p>The cell membrane controls movement of substances into and out of the cell.</p><ul><li>It is selectively permeable.</li></ul>',
    selectedText: 'Cell membrane The cell membrane controls movement of substances into and out of the cell. It is selectively permeable.'
  });
  assert.ok(Buffer.isBuffer(pdf));
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
  assert.ok(pdf.length > 1000);
});
