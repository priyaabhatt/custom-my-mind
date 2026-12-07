import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv, parseCsv, itemsFromCsvRows, parseBookmarksHtml, itemsFromBookmarks } from '../src/lib/transfer.js';
import { parseHtmlMeta } from '../src/lib/html-meta.js';

let n = 0;
const newId = () => `id${++n}`;

test('CSV round trip keeps commas, quotes and newlines', () => {
  const items = [{ id: 'a', type: 'note', title: 'Hi, "you"', url: '', domain: '', summary: '', text: 'line 1\nline 2', note: '', tags: [{ name: 'x' }, { name: 'y' }], spaces: ['s'], pinned: null, completed: false, created: 0 }];
  const rows = parseCsv(toCsv(items, [{ id: 's', name: 'Ideas' }]));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, 'Hi, "you"');
  assert.equal(rows[0].text, 'line 1\nline 2');
  assert.equal(rows[0].tags, 'x, y');
  assert.equal(rows[0].spaces, 'Ideas');
});

test('generic CSV rows become pages, quotes and notes', () => {
  const rows = parseCsv('Title,URL,Content,Note,Tags,Type\nA site,https://ex.com/a,,nice,"one, two",\n,,"To be or not to be",,,quote\nIdea,,Remember the milk,,,\n');
  const items = itemsFromCsvRows(rows, { newId });
  assert.equal(items.length, 3);
  assert.equal(items[0].kind, 'page');
  assert.equal(items[0].note, 'nice');
  assert.ok(items[0].tags.some((t) => t.name === 'two' && !t.auto));
  assert.equal(items[1].kind, 'quote');
  assert.equal(items[2].kind, 'note');
});

test('browser bookmark export becomes items tagged by folder', () => {
  const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p>
    <DT><H3>Bookmarks bar</H3><DL><p>
      <DT><A HREF="https://a.example/" ADD_DATE="1700000000">A &amp; B</A>
      <DT><H3>Recipes</H3><DL><p><DT><A HREF="https://food.example/cake">Cake</A></DL><p>
      <DT><A HREF="javascript:void(0)">Bookmarklet</A>
    </DL><p></DL>`;
  const marks = parseBookmarksHtml(html);
  assert.deepEqual(marks.map((m) => [m.title, m.folder]), [['A & B', 'Bookmarks bar'], ['Cake', 'Recipes']]);
  assert.equal(marks[0].added, 1700000000000);
  const items = itemsFromBookmarks(marks, { newId });
  assert.ok(items[1].tags.some((t) => t.name === 'recipes'));
  assert.ok(!items[0].tags.some((t) => t.name === 'bookmarks bar'));
});

test('parseHtmlMeta reads og tags, title and body text', () => {
  const html = `<html><head><title>Fallback</title><meta property="og:title" content="Real &amp; Title">
    <meta name="description" content="Desc"><meta property="og:image" content="/img.png"><link rel="icon" href="/fav.png"></head>
    <body><nav>menu</nav><p>Hello world.</p><script>x()</script></body></html>`;
  const m = parseHtmlMeta(html, 'https://ex.com/post');
  assert.equal(m.title, 'Real & Title');
  assert.equal(m.description, 'Desc');
  assert.equal(m.image, 'https://ex.com/img.png');
  assert.equal(m.favicon, 'https://ex.com/fav.png');
  assert.match(m.text, /Hello world/);
  assert.doesNotMatch(m.text, /menu|x\(\)/);
});
