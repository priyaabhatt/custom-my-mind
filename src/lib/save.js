// Building and storing items. Used by the service worker and by the mind page.

import { newId, putItem, findByUrl, getSettings } from './db.js';
import { classify, summarize, autoTags, mergeTags, domainOf } from './tagger.js';
import { processImage } from './color.js';

function base(kind, fields) {
  const now = Date.now();
  return {
    id: newId(),
    kind,
    type: kind,
    url: '',
    title: '',
    description: '',
    summary: '',
    siteName: '',
    domain: '',
    author: '',
    image: '',
    thumb: null,
    colors: [],
    text: '',
    note: '',
    tags: [],
    spaces: [],
    pinned: null,
    completed: false,
    created: now,
    bumped: now,
    modified: now,
    deleted: null,
    ...fields,
  };
}

function manualTags(tags = []) {
  return tags.map((t) => (typeof t === 'string' ? { name: t, auto: false } : { ...t, auto: false }));
}

async function attachImage(item, source, maxSize) {
  try {
    const { thumb, colors, width, height } = await processImage(source, maxSize);
    item.thumb = thumb;
    item.colors = colors;
    item.imageSize = { width, height };
  } catch (e) {
    console.warn('Custom Mind: could not process image', e);
  }
}

/** Build a page item from extracted metadata, with tags, summary and preview, without storing it. */
export async function buildPage(meta, opts = {}) {
  const url = meta.url;
  const type = classify(meta);
  const item = base('page', {
    type,
    url,
    title: meta.title || url,
    description: meta.description || '',
    siteName: meta.siteName || domainOf(url),
    domain: domainOf(url),
    author: meta.author || '',
    published: meta.published || '',
    price: meta.price || '',
    favicon: meta.favicon || '',
    image: meta.image || '',
    text: meta.text || '',
    note: opts.note || '',
    spaces: opts.spaces || [],
  });
  item.summary = summarize(item);
  item.tags = mergeTags(autoTags(item), manualTags(opts.tags));

  if (type === 'image') await attachImage(item, url, 1200);
  else if (item.image) await attachImage(item, item.image, 640);
  if (!item.thumb && opts.screenshot) await attachImage(item, opts.screenshot, 640);

  return item;
}

/**
 * Save a page from extracted metadata.
 * If the URL is already saved it is bumped to the top instead of duplicated.
 * opts: { note, tags, screenshot: dataUrl|null, spaces }
 */
export async function savePage(meta, opts = {}) {
  const url = meta.url;
  const existing = await findByUrl(url);
  if (existing) {
    existing.bumped = Date.now();
    if (opts.note) existing.note = [existing.note, opts.note].filter(Boolean).join('\n\n');
    existing.tags = mergeTags(existing.tags, manualTags(opts.tags));
    if (opts.spaces?.length) existing.spaces = [...new Set([...existing.spaces, ...opts.spaces])];
    await putItem(existing);
    return { item: existing, existed: true };
  }

  const item = await buildPage(meta, opts);
  await putItem(item);
  return { item, existed: false };
}

/** Save an image from a URL, a data URL or a Blob. */
export async function saveImage({ src, blob, pageUrl = '', pageTitle = '', note = '', tags = [] }) {
  if (src && !src.startsWith('data:')) {
    const existing = await findByUrl(src);
    if (existing) {
      existing.bumped = Date.now();
      await putItem(existing);
      return { item: existing, existed: true };
    }
  }
  const fileName = src ? decodeURIComponent((src.split(/[?#]/)[0].split('/').pop() || '')).slice(0, 120) : '';
  const item = base('image', {
    url: src && !src.startsWith('data:') ? src : '',
    sourceUrl: pageUrl,
    title: pageTitle || fileName || 'Image',
    domain: domainOf(pageUrl || src || ''),
    siteName: domainOf(pageUrl || src || ''),
    note,
  });
  await attachImage(item, blob || src, 1200);
  item.tags = mergeTags(
    [{ name: 'image', auto: true }, ...item.colors.slice(0, 2).map((c) => ({ name: c.name, auto: true }))],
    manualTags(tags),
  );
  await putItem(item);
  return { item, existed: false };
}

/** Save highlighted text as a quote. */
export async function saveQuote({ text, pageUrl = '', pageTitle = '', author = '', note = '', tags = [] }) {
  const item = base('quote', {
    url: '',
    sourceUrl: pageUrl,
    title: pageTitle || 'Quote',
    domain: domainOf(pageUrl),
    siteName: domainOf(pageUrl),
    author,
    text: text.trim(),
    note,
  });
  item.summary = summarize({ text: item.text });
  item.tags = mergeTags(
    [{ name: 'quote', auto: true }, ...autoTags({ ...item, title: '', type: '' })],
    manualTags(tags),
  );
  await putItem(item);
  return { item, existed: false };
}

/** Save a written note. The first line becomes the title. */
export async function saveNote({ text, tags = [], spaces = [] }) {
  const body = text.trim();
  const firstLine = body.split('\n')[0].replace(/^#+\s*/, '').slice(0, 120);
  const item = base('note', { title: firstLine || 'Note', text: body, spaces });
  item.summary = summarize({ text: body });
  item.tags = mergeTags(
    [{ name: 'note', auto: true }, ...autoTags({ ...item, type: '' })],
    manualTags(tags),
  );
  await putItem(item);
  return { item, existed: false };
}

/** Re-run automatic tagging on an item, keeping its manual tags. */
export function retag(item) {
  const manual = (item.tags || []).filter((t) => !t.auto);
  const auto = item.kind === 'page' ? autoTags(item) : (item.tags || []).filter((t) => t.auto);
  item.tags = mergeTags(auto, manual);
  return item;
}

export { getSettings };
