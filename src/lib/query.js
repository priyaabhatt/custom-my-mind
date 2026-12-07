// Search query parsing and matching for the local mind.
//
// Syntax:  words  "exact phrase"  -exclude  tag:design  type:recipe  domain:nytimes.com
//          color:blue  space:<name>  is:pinned  is:done  is:todo  before:2026-01-01  after:2025-06-01
//          a || b  (either side may match)

const FIELDS = new Set(['tag', 'type', 'domain', 'color', 'space', 'is', 'before', 'after', 'title', 'site']);

export function tokenize(q) {
  const tokens = [];
  const re = /(-)?(?:(\w+):)?(?:"([^"]*)"|(\S+))/g;
  let m;
  while ((m = re.exec(q || ''))) {
    const [, neg, field, phrase, word] = m;
    const value = (phrase ?? word ?? '').trim();
    if (!value && !field) continue;
    if (word === '||') { tokens.push({ op: 'or' }); continue; }
    if (word === '&&') continue;
    if (field && FIELDS.has(field.toLowerCase())) {
      tokens.push({ field: field.toLowerCase(), value: value.toLowerCase(), neg: !!neg });
    } else {
      const text = field ? `${field}:${value}` : value;
      tokens.push({ text: text.toLowerCase(), phrase: phrase != null, neg: !!neg });
    }
  }
  return tokens;
}

/** Split into OR-groups of AND-ed tokens. */
export function parseQuery(q) {
  const groups = [[]];
  for (const t of tokenize(q)) {
    if (t.op === 'or') groups.push([]);
    else groups[groups.length - 1].push(t);
  }
  return groups.filter((g) => g.length);
}

function haystack(item) {
  return [
    item.title, item.description, item.summary, item.domain, item.siteName, item.author,
    item.note, item.text?.slice(0, 20000), (item.tags || []).map((t) => t.name).join(' '),
    item.type, (item.colors || []).map((c) => c.name).join(' '),
  ].filter(Boolean).join('\n').toLowerCase();
}

function wildcard(text) {
  if (!text.endsWith('*')) return null;
  const esc = text.slice(0, -1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\p{L}\\p{N}])${esc}`, 'u');
}

function fieldMatch(item, { field, value }, ctx) {
  switch (field) {
    case 'tag': return (item.tags || []).some((t) => t.name === value || (value.endsWith('*') && t.name.startsWith(value.slice(0, -1))));
    case 'type': return item.type === value;
    case 'domain':
    case 'site': return (item.domain || '').includes(value);
    case 'title': return (item.title || '').toLowerCase().includes(value);
    case 'color': return (item.colors || []).some((c) => c.name === value);
    case 'space': {
      const ids = (ctx.spaces || []).filter((s) => s.name.toLowerCase() === value || s.id === value).map((s) => s.id);
      return (item.spaces || []).some((id) => ids.includes(id));
    }
    case 'is':
      if (value === 'pinned') return item.pinned != null;
      if (value === 'done' || value === 'completed') return !!item.completed;
      if (value === 'todo') return !item.completed;
      if (value === 'synced') return item.sync?.status === 'synced';
      return item.type === value;
    case 'before': return item.created < Date.parse(value);
    case 'after': return item.created >= Date.parse(value);
    default: return false;
  }
}

function textScore(item, hay, text) {
  const wc = wildcard(text);
  if (wc) return wc.test(hay) ? 1 : 0;
  if (!hay.includes(text)) return 0;
  let score = 1;
  if ((item.title || '').toLowerCase().includes(text)) score += 3;
  if ((item.tags || []).some((t) => t.name === text)) score += 3;
  if ((item.domain || '').includes(text)) score += 2;
  if ((item.summary || item.description || '').toLowerCase().includes(text)) score += 1;
  return score;
}

/** Return a relevance score > 0 if the item matches, else 0. */
export function scoreItem(item, groups, ctx = {}) {
  if (!groups.length) return 1;
  const hay = haystack(item);
  let best = 0;
  for (const group of groups) {
    let score = 0;
    let ok = true;
    for (const t of group) {
      const hit = t.field ? (fieldMatch(item, t, ctx) ? 2 : 0) : textScore(item, hay, t.text);
      if (t.neg ? hit > 0 : hit === 0) { ok = false; break; }
      if (!t.neg) score += hit;
    }
    if (ok) best = Math.max(best, score || 1);
  }
  return best;
}

export function search(items, q, ctx = {}) {
  const groups = parseQuery(q);
  if (!groups.length) return items;
  return items
    .map((item) => ({ item, score: scoreItem(item, groups, ctx) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || b.item.bumped - a.item.bumped)
    .map((r) => r.item);
}
