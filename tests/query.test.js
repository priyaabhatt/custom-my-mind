import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery, search } from '../src/lib/query.js';

const items = [
  { id: '1', title: 'Sourdough bread', type: 'recipe', domain: 'food.example', tags: [{ name: 'baking' }], colors: [{ name: 'brown' }], created: Date.parse('2026-01-05'), bumped: 3, pinned: null },
  { id: '2', title: 'Design systems at scale', type: 'article', domain: 'design.example', tags: [{ name: 'design' }], colors: [{ name: 'blue' }], created: Date.parse('2025-03-01'), bumped: 2, pinned: 1, completed: true },
  { id: '3', title: 'Blue lamp', type: 'product', domain: 'shop.example', tags: [{ name: 'home decor' }], colors: [{ name: 'blue' }], created: Date.parse('2026-02-01'), bumped: 1, pinned: null, spaces: ['s1'] },
];
const ids = (r) => r.map((i) => i.id);

test('parses fields, phrases, negation and OR', () => {
  const g = parseQuery('tag:design "at scale" -lamp || type:recipe');
  assert.equal(g.length, 2);
  assert.deepEqual(g[0][0], { field: 'tag', value: 'design', neg: false });
  assert.equal(g[0][1].text, 'at scale');
  assert.equal(g[0][2].neg, true);
});

test('plain words rank title matches first', () => {
  assert.deepEqual(ids(search(items, 'blue')), ['3', '2']);
});

test('field filters', () => {
  assert.deepEqual(ids(search(items, 'type:recipe')), ['1']);
  assert.deepEqual(ids(search(items, 'color:blue -lamp')), ['2']);
  assert.deepEqual(ids(search(items, 'tag:"home decor"')), ['3']);
  assert.deepEqual(ids(search(items, 'is:pinned')), ['2']);
  assert.deepEqual(ids(search(items, 'is:done')), ['2']);
  assert.deepEqual(ids(search(items, 'after:2026-01-01')), ['1', '3']);
  assert.deepEqual(ids(search(items, 'space:wishlist', { spaces: [{ id: 's1', name: 'Wishlist' }] })), ['3']);
  assert.deepEqual(ids(search(items, 'domain:shop')), ['3']);
});

test('OR and wildcards', () => {
  assert.deepEqual(ids(search(items, 'type:recipe || type:product')).sort(), ['1', '3']);
  assert.deepEqual(ids(search(items, 'sour*')), ['1']);
});

test('empty query returns everything', () => {
  assert.equal(search(items, '  ').length, 3);
});
