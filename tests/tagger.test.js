import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, keywords, summarize, autoTags, mergeTags, domainOf } from '../src/lib/tagger.js';

test('classify uses JSON-LD, domains, og:type and price', () => {
  assert.equal(classify({ url: 'https://x.com/a', ldTypes: ['Recipe'] }), 'recipe');
  assert.equal(classify({ url: 'https://www.youtube.com/watch?v=1' }), 'video');
  assert.equal(classify({ url: 'https://github.com/a/b' }), 'code');
  assert.equal(classify({ url: 'https://shop.example/p', price: 'USD 20' }), 'product');
  assert.equal(classify({ url: 'https://blog.example/p', ogType: 'article' }), 'article');
  assert.equal(classify({ url: 'https://a.example/doc.pdf' }), 'pdf');
  assert.equal(classify({ url: 'https://a.example/pic.JPG?x=1' }), 'image');
  assert.equal(classify({ url: 'https://a.example/' }), 'website');
});

test('keywords favour repeated title words and skip stopwords', () => {
  const k = keywords({
    title: 'Sourdough bread for beginners',
    description: 'A simple sourdough bread recipe',
    text: 'Sourdough starter. Bread flour and water. The sourdough rises overnight.',
  });
  assert.equal(k[0], 'sourdough');
  assert.ok(k.includes('bread'));
  assert.ok(!k.includes('for'));
  assert.ok(!k.includes('the'));
});

test('summarize prefers the description, else the first sentences', () => {
  assert.equal(summarize({ description: 'A long enough description that is clearly more than sixty characters.' }),
    'A long enough description that is clearly more than sixty characters.');
  const s = summarize({ text: '# Heading\n\nFirst sentence here. Second one. ' + 'x'.repeat(500) + '.' });
  assert.equal(s, 'First sentence here. Second one.');
});

test('autoTags includes the type and mergeTags keeps manual tags', () => {
  const tags = autoTags({ type: 'recipe', title: 'Lemon cake lemon cake', description: 'lemon cake', text: '' });
  assert.ok(tags.some((t) => t.name === 'recipe' && t.auto));
  const merged = mergeTags([{ name: 'Lemon', auto: true }], [{ name: 'lemon', auto: false }, { name: 'baking', auto: false }]);
  assert.deepEqual(merged, [{ name: 'lemon', auto: false }, { name: 'baking', auto: false }]);
});

test('domainOf strips www and tolerates junk', () => {
  assert.equal(domainOf('https://www.example.com/a'), 'example.com');
  assert.equal(domainOf('not a url'), '');
});
