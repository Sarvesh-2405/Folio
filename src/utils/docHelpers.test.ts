import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBlocksFromPdfLines,
  computeDocumentStats,
  createStarterDocuments,
  documentToMarkdown,
  extractOutline,
  filterDocuments,
} from './docHelpers';

test('computes accurate word count and terminal count on starter lesson', () => {
  const docs = createStarterDocuments();
  const primeDoc = docs[0];
  const stats = computeDocumentStats(primeDoc);

  assert.ok(stats.words > 60, 'Expected starter lesson to have > 60 words');
  assert.equal(stats.terminalCount, 1);
  assert.ok(stats.readingMinutes >= 1);
});

test('extracts headings and inline terminals into document outline', () => {
  const docs = createStarterDocuments();
  const outline = extractOutline(docs[0].blocks);

  assert.ok(outline.some((o) => o.level === 1 && o.text.includes('Prime Numbers')));
  assert.ok(outline.some((o) => o.text.includes('Terminal: prime_numbers.py')));
});

test('converts extracted PDF lines into headings, bullet lists, paragraphs, and Python terminals', () => {
  const blocks = buildBlocksFromPdfLines([
    { pageNumber: 1, text: 'Loops and Primes', fontSize: 22, y: 700, isBold: true },
    { pageNumber: 1, text: 'This is a normal paragraph explaining prime testing.', fontSize: 12, y: 660 },
    { pageNumber: 1, text: '- First key property of primes', fontSize: 12, y: 630 },
    { pageNumber: 1, text: '- Second key property of primes', fontSize: 12, y: 610 },
    { pageNumber: 1, text: 'def is_prime(n):', fontSize: 10, y: 550 },
    { pageNumber: 1, text: '    return n > 1', fontSize: 10, y: 536 },
    { pageNumber: 1, text: 'print(is_prime(7))', fontSize: 10, y: 522 },
  ]);

  assert.ok(blocks.some((b) => b.type === 'richtext' && b.html.includes('<h1>Loops and Primes</h1>')));
  assert.ok(blocks.some((b) => b.type === 'richtext' && b.html.includes('<ul>')));
  const term = blocks.find((b) => b.type === 'terminal');
  assert.ok(term && term.type === 'terminal');
  assert.match(term.code, /def is_prime\(n\):/);
});

test('filters documents by title and code content and exports markdown', () => {
  const docs = createStarterDocuments();
  assert.equal(filterDocuments(docs, 'fibonacci').length, 1);
  assert.equal(filterDocuments(docs, 'isqrt').length, 1);
  assert.equal(filterDocuments(docs, 'nonexistent-xyz').length, 0);

  const md = documentToMarkdown(docs[0]);
  assert.match(md, /^# Prime Numbers & Loops in Python/);
  assert.match(md, /```python/);
});
