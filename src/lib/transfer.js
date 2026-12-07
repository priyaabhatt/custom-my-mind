// Export and import formats. Pure functions, so they can be tested in Node.

import { domainOf, classify, summarize, autoTags, mergeTags } from './tagger.js';

// ---------- CSV ----------

const CSV_COLUMNS = ['id', 'type', 'title', 'url', 'source_url', 'domain', 'summary', 'text', 'note', 'tags', 'spaces', 'pinned', 'completed', 'created'];

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(items, spaces = []) {
  const spaceName = new Map(spaces.map((s) => [s.id, s.name]));
  const rows = items.map((i) => [
    i.id, i.type, i.title, i.url, i.sourceUrl || '', i.domain, i.summary, i.text, i.note,
    (i.tags || []).map((t) => t.name).join(', '),
    (i.spaces || []).map((id) => spaceName.get(id) || id).join(', '),
    i.pinned != null ? 'yes' : '', i.completed ? 'yes' : '', new Date(i.created).toISOString(),
  ].map(csvCell).join(','));
  return [CSV_COLUMNS.join(','), ...rows].join('\n');
}

/** RFC 4180 CSV parser. Returns an array of objects keyed by lower-cased header. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [header, ...body] = rows.filter((r) => r.some((c) => c.trim()));
  if (!header) return [];
  const keys = header.map((h) => h.trim().toLowerCase().replace(/^﻿/, ''));
  return body.map((r) => Object.fromEntries(keys.map((k, idx) => [k, r[idx] ?? ''])));
}

const pick = (row, ...names) => {
  for (const n of names) if (row[n] != null && String(row[n]).trim()) return String(row[n]).trim();
  return '';
};

/**
 * Turn CSV rows into items. Accepts this extension's own CSV and generic exports
 * (for example a cards.csv with title / url / content / note / tags columns).
 */
export function itemsFromCsvRows(rows, { newId, now = Date.now() }) {
  return rows.map((row, idx) => {
    const url = pick(row, 'url', 'link', 'source', 'source_url', 'href');
    const text = pick(row, 'text', 'content', 'body', 'quote', 'highlight', 'description');
    const title = pick(row, 'title', 'name') || (text ? text.split('\n')[0].slice(0, 120) : url);
    let type = pick(row, 'type', 'kind').toLowerCase();
    let kind = 'page';
    if (!url && text) { kind = /quote|highlight/.test(type) ? 'quote' : 'note'; type = kind; }
    else if (!type || type === 'bookmark' || type === 'webpage') type = classify({ url, text });
    const created = Date.parse(pick(row, 'created', 'created_at', 'date', 'saved')) || now - idx;
    const item = {
      id: newId(), kind, type, url, title, text,
      description: '', summary: pick(row, 'summary'), siteName: domainOf(url), domain: domainOf(url),
      author: pick(row, 'author'), image: '', thumb: null, colors: [], note: pick(row, 'note', 'notes'),
      tags: [], spaces: [], pinned: null, completed: /^(yes|true|1)$/i.test(pick(row, 'completed')),
      created, bumped: created, modified: now, deleted: null, sourceUrl: pick(row, 'source_url'),
    };
    if (!item.summary) item.summary = summarize(item);
    const manual = pick(row, 'tags', 'tag', 'labels').split(/[,;]/).map((s) => s.trim()).filter(Boolean)
      .map((name) => ({ name, auto: false }));
    item.tags = mergeTags(autoTags(item), manual);
    return item;
  }).filter((i) => i.url || i.text);
}

// ---------- browser bookmarks (Netscape HTML, exported by every browser) ----------

export function parseBookmarksHtml(html) {
  const out = [];
  const folders = [];
  const re = /<(H3)[^>]*>([\s\S]*?)<\/H3>|<A\s([^>]*)>([\s\S]*?)<\/A>|<\/DL>/gi;
  let m;
  const decode = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
  while ((m = re.exec(html))) {
    if (m[1]) folders.push(decode(m[2]));
    else if (m[3] != null) {
      const href = m[3].match(/HREF="([^"]*)"/i)?.[1];
      const added = +(m[3].match(/ADD_DATE="(\d+)"/i)?.[1] || 0);
      if (href && /^https?:/i.test(href)) {
        out.push({ url: decode(href), title: decode(m[4]) || href, folder: folders[folders.length - 1] || '', added: added ? added * 1000 : 0 });
      }
    } else folders.pop();
  }
  return out;
}

export function itemsFromBookmarks(bookmarks, { newId, now = Date.now() }) {
  return bookmarks.map((b, idx) => {
    const created = b.added || now - idx;
    const item = {
      id: newId(), kind: 'page', type: classify({ url: b.url }), url: b.url, title: b.title,
      description: '', summary: '', siteName: domainOf(b.url), domain: domainOf(b.url), author: '',
      image: '', thumb: null, colors: [], text: '', note: '', tags: [], spaces: [], pinned: null,
      completed: false, created, bumped: created, modified: now, deleted: null, needsEnrich: true,
    };
    const folderTag = b.folder && !/^(bookmarks( bar| menu| toolbar)?|other bookmarks|favorites)$/i.test(b.folder)
      ? [{ name: b.folder.toLowerCase(), auto: false }] : [];
    item.tags = mergeTags(autoTags(item), folderTag);
    return item;
  });
}

// ---------- JSON backup ----------

export const BACKUP_FORMAT = 'custom-mind-backup';

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(url) {
  return (await fetch(url)).blob();
}
