import {
  allItems, allSpaces, getItem, putItem, updateItem, trashItem, restoreItem, deleteItemForever,
  putSpace, deleteSpace, newId, onChange, getSettings, saveSettings, purgeTrash,
} from '../lib/db.js';
import { search } from '../lib/query.js';
import { TYPE_LABELS, mergeTags } from '../lib/tagger.js';
import { COLOR_NAMES } from '../lib/color.js';
import { saveNote, saveImage, savePage, buildPage, retag } from '../lib/save.js';
import { parseHtmlMeta } from '../lib/html-meta.js';
import {
  toCsv, parseCsv, itemsFromCsvRows, parseBookmarksHtml, itemsFromBookmarks,
  BACKUP_FORMAT, blobToDataUrl, dataUrlToBlob,
} from '../lib/transfer.js';
import { aiStatus, aiAvailable, aiSummarize, aiTags } from '../lib/ai.js';
import { applyTheme } from '../theme.js';

// ---------- tiny DOM helper ----------

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
  return el;
}
const $ = (id) => document.getElementById(id);

// ---------- state ----------

const state = {
  items: [],
  trash: [],
  spaces: [],
  view: 'all', // all | pinned | todo | trash | space:<id>
  q: new URLSearchParams(location.search).get('q') || '',
  type: null,
  color: null,
  ai: { summarizer: 'unavailable', prompt: 'unavailable' },
};
const blobUrls = new Map(); // item id -> object URL for its thumbnail

function thumbUrl(item) {
  if (!item.thumb) return null;
  const cached = blobUrls.get(item.id);
  if (cached && cached.blob === item.thumb) return cached.url;
  if (cached) URL.revokeObjectURL(cached.url);
  const url = URL.createObjectURL(item.thumb);
  blobUrls.set(item.id, { blob: item.thumb, url });
  return url;
}

async function load() {
  const [items, spaces] = await Promise.all([allItems({ includeDeleted: true }), allSpaces()]);
  state.items = items.filter((i) => !i.deleted);
  state.trash = items.filter((i) => i.deleted).sort((a, b) => b.deleted - a.deleted);
  state.spaces = spaces;
}

// ---------- filtering ----------

function baseItems() {
  const v = state.view;
  if (v === 'trash') return state.trash;
  if (v === 'pinned') return state.items.filter((i) => i.pinned != null).sort((a, b) => a.pinned - b.pinned);
  if (v === 'todo') return state.items.filter((i) => !i.completed && ['article', 'video', 'book', 'movie', 'music'].includes(i.type));
  if (v.startsWith('space:')) {
    const space = state.spaces.find((s) => s.id === v.slice(6));
    if (!space) return [];
    const manual = state.items.filter((i) => i.spaces?.includes(space.id));
    if (!space.query) return manual;
    const smart = search(state.items, space.query, { spaces: state.spaces });
    return [...new Set([...manual, ...smart])].sort((a, b) => b.bumped - a.bumped);
  }
  return state.items;
}

function visibleItems() {
  let items = baseItems();
  if (state.q.trim()) items = search(items, state.q, { spaces: state.spaces });
  if (state.type) items = items.filter((i) => i.type === state.type);
  if (state.color) items = items.filter((i) => i.colors?.some((c) => c.name === state.color));
  return items;
}

// ---------- rendering ----------

function render() {
  renderTabs();
  renderFilters();
  renderGrid();
}

function renderTabs() {
  $('count-trash').textContent = state.trash.length || '';
  $('spaces').replaceChildren(...state.spaces.map((s) => h('button', {
    class: 'tab', 'data-view': `space:${s.id}`,
    onclick: () => setView(`space:${s.id}`),
    ondblclick: () => editSpace(s),
    title: s.query ? `Smart space: ${s.query}. Double-click to edit.` : 'Double-click to edit',
  }, s.name, s.query ? h('span', { class: 'smart', 'aria-label': '(smart)' }, '✦') : null)));
  for (const b of document.querySelectorAll('.tab[data-view], .menu [data-view]')) {
    b.setAttribute('aria-current', String(b.dataset.view === state.view));
  }
  updateTabsArrow();
}

function updateTabsArrow() {
  const el = $('tabs');
  $('tabs-next').hidden = el.scrollWidth - el.clientWidth - el.scrollLeft < 8;
}

function renderFilters() {
  const items = baseItems();
  const counts = new Map();
  for (const i of items) counts.set(i.type, (counts.get(i.type) || 0) + 1);
  const types = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  $('filters').replaceChildren(...types.map(([type, n]) =>
    h('button', {
      class: 'chip', 'aria-pressed': String(state.type === type),
      onclick: () => { state.type = state.type === type ? null : type; render(); },
    }, TYPE_LABELS[type] || type, h('span', { class: 'n' }, n))));

  const colorsPresent = new Set(items.flatMap((i) => (i.colors || []).map((c) => c.name)));
  const swatchHex = { red: '#d9433b', orange: '#ef8a2f', yellow: '#f2cd3c', green: '#4c9a52', teal: '#2a9d99', blue: '#3a6fd8', purple: '#8250c4', pink: '#e57aa8', brown: '#8a5a3b', black: '#1b1b1b', gray: '#9a9a9a', white: '#f4f4f4' };
  $('colors').replaceChildren(...COLOR_NAMES.filter((c) => colorsPresent.has(c)).map((c) =>
    h('button', {
      class: 'swatch', style: { background: swatchHex[c] }, title: c, 'aria-label': `Only ${c} items`,
      'aria-pressed': String(state.color === c),
      onclick: () => { state.color = state.color === c ? null : c; render(); },
    })));
  const active = !!(state.type || state.color);
  $('open-filters').style.color = active ? 'var(--accent)' : '';
}

function toggleFilters(open = $('filter-panel').hidden) {
  $('filter-panel').hidden = !open;
  $('open-filters').setAttribute('aria-expanded', String(open));
}

const VIEW_TITLES = { all: '', pinned: 'Top of mind', todo: 'Reading list', trash: 'Trash' };

function renderGrid() {
  const items = visibleItems();
  const space = state.view.startsWith('space:') ? state.spaces.find((s) => s.id === state.view.slice(6)) : null;
  $('view-title').textContent = space ? space.name : VIEW_TITLES[state.view] || '';
  $('grid').replaceChildren(...items.slice(0, 600).map(card));
  const empty = $('empty');
  empty.hidden = items.length > 0;
  if (!items.length) {
    empty.textContent = state.q ? `Nothing matches “${state.q}”. Try fewer words, or search by tag:, type:, color: or domain:.`
      : state.view === 'trash' ? 'The trash is empty. Removed items stay here for 30 days.'
      : state.view === 'pinned' ? 'Nothing pinned yet. Open any pin and choose “Pin to top of mind”.'
      : space ? 'This space is empty. Open a pin and add it here, or give the space a smart rule.'
      : 'Your mind is empty. Save a page with the toolbar button or Ctrl+Shift+S, right-click an image or a highlighted quote, or press + to write a note.';
  }
}

// ---------- new note ----------

let composerSpace = null;
function openComposer() {
  composerSpace = state.view.startsWith('space:') ? state.spaces.find((s) => s.id === state.view.slice(6) && !s.query) : null;
  $('composer-form').reset();
  $('composer').showModal();
}
$('open-composer').onclick = openComposer;
$('composer-form').elements.text.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); $('composer').close('save'); }
});
$('composer').addEventListener('close', async () => {
  const text = $('composer-form').elements.text.value.trim();
  if ($('composer').returnValue !== 'save' || !text) return;
  const tags = [...text.matchAll(/(^|\s)#([\p{L}\p{N}_-]{2,30})/gu)].map((m) => m[2].toLowerCase());
  await saveNote({ text, tags, spaces: composerSpace ? [composerSpace.id] : [] });
  $('composer').returnValue = '';
  await refresh();
  toast('Note saved');
});

// ---------- pins ----------

const DOTS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';

function card(item) {
  const img = thumbUrl(item);
  const open = () => openDetail(item.id);
  let media;
  if (item.kind === 'quote') {
    media = h('div', { class: 'pin-tile' }, h('blockquote', {}, `“${item.text}”`), item.author ? h('span', { class: 'kind' }, item.author) : null);
  } else if (item.kind === 'note') {
    media = h('div', { class: 'pin-tile' }, h('span', { class: 'kind' }, 'Note'), h('div', { class: 'note-text' }, item.text));
  } else if (img) {
    media = h('img', { src: img, alt: item.title, loading: 'lazy', style: aspect(item) });
  } else {
    media = h('div', { class: 'pin-tile' }, h('span', { class: 'kind' }, TYPE_LABELS[item.type] || item.type),
      h('h3', {}, item.title), item.summary ? h('p', {}, item.summary) : null);
  }
  const link = item.url || item.sourceUrl;
  const badge = link && item.domain ? h('a', {
    class: 'pin-badge', href: link, target: '_blank', rel: 'noopener', tabindex: '-1',
    onclick: (e) => e.stopPropagation(),
  }, `↗ ${item.domain}`) : null;
  const flag = item.pinned != null ? h('span', { class: 'pin-flag', title: 'Top of mind' }, 'Top') : null;
  const more = h('button', { class: 'pin-more', 'aria-label': `More about ${item.title}`, onclick: open });
  more.innerHTML = DOTS;
  const showCaption = item.kind !== 'note' && item.kind !== 'quote';
  return h('div', { class: `pin ${item.kind} ${item.completed ? 'done' : ''}` },
    h('div', {
      class: 'pin-media', role: 'button', tabindex: '0', onclick: open,
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } },
      'aria-label': `${TYPE_LABELS[item.type] || item.type}: ${item.title}`,
    }, media, flag, badge),
    showCaption ? h('div', { class: 'pin-caption' },
      h('span', { class: 'title', title: item.title }, item.title),
      item.price ? h('span', { class: 'price' }, item.price) : null,
      more) : null);
}

function aspect(item) {
  const s = item.imageSize;
  if (!s?.width || !s?.height) return null;
  const ratio = Math.min(Math.max(s.width / s.height, 0.5), 3);
  return { aspectRatio: String(ratio), objectFit: 'cover' };
}

// ---------- detail ----------

let detailId = null;

async function openDetail(id) {
  const item = await getItem(id);
  if (!item) return;
  detailId = id;
  history.replaceState(null, '', `#item=${id}`);
  renderDetail(item);
  const d = $('detail');
  if (!d.open) d.showModal();
}

function closeDetail() {
  $('detail').close();
}

$('detail').addEventListener('close', () => {
  detailId = null;
  history.replaceState(null, '', location.pathname + location.search);
});
$('detail').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeDetail(); });

function stageFor(item) {
  const img = thumbUrl(item);
  if (item.kind === 'note') {
    const ed = h('textarea', { class: 'note-editor', 'aria-label': 'Note text' });
    ed.value = item.text;
    ed.addEventListener('change', async () => {
      const text = ed.value.trim();
      await updateItem(item.id, (it) => ({ text, title: text.split('\n')[0].replace(/^#+\s*/, '').slice(0, 120) || 'Note' }));
      refresh();
    });
    return h('div', { class: 'stage' }, ed);
  }
  if (item.kind === 'quote') {
    return h('div', { class: 'stage' }, h('blockquote', { class: 'big-quote' }, item.text,
      item.author ? h('footer', { class: 'muted', style: { font: '15px var(--sans)', marginTop: '20px' } }, `— ${item.author}`) : null));
  }
  if (item.kind === 'image' && img) return h('div', { class: 'stage' }, h('img', { src: item.url || img, alt: item.title, onerror: (e) => { e.target.src = img; } }));
  if (item.text && item.text.length > 400) {
    return h('div', { class: 'stage' }, h('article', { class: 'reader' },
      img ? h('img', { src: img, alt: '', style: { borderRadius: '12px', marginBottom: '24px' } }) : null,
      h('h1', {}, item.title),
      h('div', { class: 'byline' }, [item.author, item.siteName, item.published ? new Date(item.published).toLocaleDateString() : ''].filter(Boolean).join(' · ')),
      ...renderMarkdownish(item.text.replace(/^#\s+(.*)\n*/, (m, t) => (t.trim() === item.title.trim() ? '' : m)))));
  }
  if (img) return h('div', { class: 'stage' }, h('img', { src: img, alt: '' }));
  return h('div', { class: 'stage' }, h('div', { class: 'placeholder' }, h('span', { class: 'big-domain' }, item.domain || 'No preview'), item.summary || ''));
}

function renderMarkdownish(text) {
  return text.split(/\n{2,}/).slice(0, 400).map((block) => {
    const m = block.match(/^(#{1,3})\s+(.*)/);
    if (m) return h(`h${m[1].length + 1}`, {}, m[2]);
    if (block.startsWith('> ')) return h('blockquote', {}, block.slice(2));
    if (block.startsWith('- ')) return h('p', {}, '• ' + block.slice(2));
    return h('p', {}, block);
  });
}

function linkedItems(item) {
  const own = item.kind === 'note' ? item.text : item.note || '';
  const outgoing = [...own.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1].toLowerCase().trim());
  const out = state.items.filter((i) => i.id !== item.id && outgoing.includes((i.title || '').toLowerCase().trim()));
  const title = (item.title || '').toLowerCase().trim();
  const back = title ? state.items.filter((i) => i.id !== item.id &&
    [...`${i.kind === 'note' ? i.text : ''}\n${i.note || ''}`.matchAll(/\[\[([^\]]+)\]\]/g)].some((m) => m[1].toLowerCase().trim() === title)) : [];
  return [...new Set([...out, ...back])];
}

function renderDetail(item) {
  const d = $('detail');
  const isTrash = !!item.deleted;

  const title = h('textarea', { class: 'title-input', rows: 2, 'aria-label': 'Title' });
  title.value = item.title;
  title.addEventListener('change', async () => { await updateItem(item.id, { title: title.value.trim() || item.title }); refresh(); });
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); title.blur(); } });

  const tagInput = h('input', { class: 'tag-add', placeholder: '+ tag', 'aria-label': 'Add tag' });
  tagInput.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter' || !tagInput.value.trim()) return;
    const names = tagInput.value.split(',').map((s) => s.trim()).filter(Boolean);
    const it = await updateItem(item.id, (i) => ({ tags: mergeTags(i.tags, names.map((name) => ({ name, auto: false }))) }));
    await refresh(); renderDetail(it);
    $('detail').querySelector('.tag-add')?.focus();
  });
  const tags = h('div', { class: 'tags' }, ...item.tags.map((t) => h('span', { class: `tag ${t.auto ? '' : 'manual'}`, title: t.auto ? 'Added automatically' : 'Added by you' },
    h('a', { onclick: () => { closeDetail(); setQuery(`tag:${t.name.includes(' ') ? `"${t.name}"` : t.name}`); }, style: { cursor: 'pointer' } }, t.name),
    h('button', {
      'aria-label': `Remove tag ${t.name}`,
      onclick: async () => { const it = await updateItem(item.id, (i) => ({ tags: i.tags.filter((o) => o.name !== t.name) })); await refresh(); renderDetail(it); },
    }, '×'))), tagInput);

  const manualSpaces = state.spaces.filter((s) => !s.query);
  const spaceChips = h('div', { class: 'space-chips' }, ...manualSpaces.map((s) => h('button', {
    class: 'chip', 'aria-pressed': String(item.spaces?.includes(s.id)),
    onclick: async () => {
      const it = await updateItem(item.id, (i) => ({ spaces: i.spaces?.includes(s.id) ? i.spaces.filter((x) => x !== s.id) : [...(i.spaces || []), s.id] }));
      await refresh(); renderDetail(it);
    },
  }, s.name)), h('button', { class: 'chip', onclick: () => editSpace(null, item.id) }, '+ New space'));

  const note = h('textarea', { class: 'input', placeholder: 'Add a note… use [[Title]] to link another card', 'aria-label': 'Note' });
  note.value = item.note || '';
  note.addEventListener('change', async () => { await updateItem(item.id, { note: note.value.trim() }); refresh(); });

  const linked = linkedItems(item);
  const aiRow = aiAvailable(state.ai) && !isTrash ? h('div', { class: 'ai-row' },
    state.ai.summarizer !== 'unavailable' ? h('button', { class: 'btn small', onclick: (e) => runAi(e.target, item, 'summary') }, 'Summarize on this device') : null,
    state.ai.prompt !== 'unavailable' ? h('button', { class: 'btn small', onclick: (e) => runAi(e.target, item, 'tags') }, 'Suggest tags on this device') : null) : null;

  const actions = isTrash
    ? [h('button', { class: 'btn', onclick: async () => { await restoreItem(item.id); await refresh(); closeDetail(); toast('Restored'); } }, 'Restore'),
      h('button', { class: 'btn danger', onclick: async () => { await deleteItemForever(item.id); await refresh(); closeDetail(); toast('Deleted forever'); } }, 'Delete forever')]
    : [h('button', { class: 'btn', onclick: () => togglePin(item) }, item.pinned != null ? 'Unpin' : 'Pin to top of mind'),
      h('button', { class: 'btn', onclick: async () => { const it = await updateItem(item.id, { completed: !item.completed }); await refresh(); renderDetail(it); } }, item.completed ? 'Mark as not done' : 'Mark as done'),
      item.kind === 'page' && !item.thumb && item.url ? h('button', { class: 'btn', onclick: (e) => refetch(e.target, item) }, 'Fetch preview') : null,
      h('button', { class: 'btn danger', onclick: () => remove(item) }, 'Delete')];

  const sourceLink = item.url || item.sourceUrl;
  d.replaceChildren(
    stageFor(item),
    h('div', { class: 'panel' },
      h('div', { class: 'row' },
        h('span', { class: 'tag' }, TYPE_LABELS[item.type] || item.type),
        item.price ? h('span', { class: 'tag' }, item.price) : null,
        h('span', { class: 'spacer' }),
        h('button', { class: 'icon-btn close', 'aria-label': 'Close', onclick: closeDetail }, '×')),
      title,
      sourceLink ? h('a', { class: 'link', href: sourceLink, target: '_blank', rel: 'noopener' }, (item.domain || sourceLink) + ' ↗') : null,
      item.summary || item.aiSummary ? h('div', {}, h('h4', {}, item.aiSummary ? 'Summary (on-device AI)' : 'Summary'), h('p', { class: 'summary' }, item.aiSummary || item.summary)) : null,
      aiRow,
      h('div', {}, h('h4', {}, 'Tags'), tags),
      item.colors?.length ? h('div', {}, h('h4', {}, 'Colours'), h('div', { class: 'swatches' }, ...item.colors.map((c) =>
        h('button', { class: 'swatch', style: { background: c.hex }, title: c.name, 'aria-label': `Find ${c.name} items`, onclick: () => { closeDetail(); state.color = c.name; toggleFilters(true); render(); } })))) : null,
      h('div', {}, h('h4', {}, 'Spaces'), spaceChips),
      item.kind !== 'note' ? h('div', {}, h('h4', {}, 'Note'), note) : null,
      linked.length ? h('div', { class: 'linked' }, h('h4', {}, 'Linked'), ...linked.map((l) => h('a', { onclick: () => openDetail(l.id) }, l.title))) : null,
      h('div', { class: 'meta-list' },
        h('span', {}, `Saved ${new Date(item.created).toLocaleString()}`),
        item.bumped !== item.created ? h('span', {}, `Saved again ${new Date(item.bumped).toLocaleString()}`) : null,
        item.author ? h('span', {}, `By ${item.author}`) : null,
        isTrash ? h('span', {}, `In the trash since ${new Date(item.deleted).toLocaleDateString()}`) : null),
      h('div', { class: 'actions' }, ...actions)),
  );
}

async function runAi(btn, item, what) {
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Working…';
  try {
    const progress = (p) => { btn.textContent = `Downloading model ${Math.round(p * 100)}%`; };
    let it;
    if (what === 'summary') {
      const aiSummary = await aiSummarize(item, progress);
      it = await updateItem(item.id, { aiSummary });
    } else {
      const names = await aiTags(item, progress);
      it = await updateItem(item.id, (i) => ({ tags: mergeTags(i.tags, names.map((name) => ({ name, auto: true }))) }));
    }
    await refresh();
    if (detailId === item.id) renderDetail(it);
  } catch (e) {
    toast(String(e.message || e));
    btn.textContent = label;
    btn.disabled = false;
  }
}

async function refetch(btn, item) {
  btn.disabled = true;
  btn.textContent = 'Fetching…';
  try {
    const res = await fetch(item.url, { credentials: 'omit' });
    const meta = parseHtmlMeta(await res.text(), item.url);
    const fresh = await buildPage(meta);
    const keep = { title: item.title, note: item.note, spaces: item.spaces, pinned: item.pinned, created: item.created, bumped: item.bumped };
    const merged = { ...fresh, ...keep, id: item.id, url: item.url, tags: mergeTags(fresh.tags, item.tags.filter((t) => !t.auto)), needsEnrich: false };
    await putItem(merged);
    await refresh();
    renderDetail(merged);
  } catch (e) {
    toast(`Couldn't fetch this page: ${e.message || e}`);
    btn.textContent = 'Fetch preview';
    btn.disabled = false;
  }
}

async function togglePin(item) {
  let pinned = null;
  if (item.pinned == null) pinned = Math.max(0, ...state.items.filter((i) => i.pinned != null).map((i) => i.pinned)) + 1;
  const it = await updateItem(item.id, { pinned });
  await refresh();
  renderDetail(it);
}

async function remove(item) {
  await trashItem(item.id);
  closeDetail();
  await refresh();
  toast('Moved to the trash', 'Undo', async () => { await restoreItem(item.id); refresh(); });
}

// ---------- spaces ----------

let spaceEditing = null;
let spaceAddItem = null;

function editSpace(space, addItemId = null) {
  spaceEditing = space;
  spaceAddItem = addItemId;
  const f = $('space-form');
  f.reset();
  $('space-dialog-title').textContent = space ? 'Edit space' : 'New space';
  f.elements.name.value = space?.name || '';
  f.elements.query.value = space?.query || '';
  $('space-delete').hidden = !space;
  $('space-dialog').showModal();
}

$('space-dialog').addEventListener('close', async () => {
  const action = $('space-dialog').returnValue;
  const f = $('space-form');
  if (action === 'save') {
    const name = f.elements.name.value.trim();
    if (!name) return;
    const space = { ...(spaceEditing || { id: newId(), created: Date.now() }), name, query: f.elements.query.value.trim() };
    await putSpace(space);
    if (spaceAddItem && !space.query) await updateItem(spaceAddItem, (i) => ({ spaces: [...new Set([...(i.spaces || []), space.id])] }));
    await refresh();
    if (spaceAddItem && detailId) renderDetail(await getItem(detailId));
    else setView(`space:${space.id}`);
  } else if (action === 'delete' && spaceEditing) {
    await deleteSpace(spaceEditing.id);
    if (state.view === `space:${spaceEditing.id}`) state.view = 'all';
    await refresh();
  }
  $('space-dialog').returnValue = '';
});
$('new-space').onclick = () => editSpace(null);

// ---------- serendipity ----------

function openSerendipity() {
  const d = $('serendipity');
  const weekAgo = Date.now() - 7 * 864e5;
  let pool = state.items.filter((i) => i.bumped < weekAgo);
  if (pool.length < 3) pool = [...state.items];
  pool.sort(() => Math.random() - 0.5);
  let idx = 0;
  const show = () => {
    const item = pool[idx];
    if (!item) {
      d.replaceChildren(h('div', { class: 'inner' }, h('h3', {}, 'That’s everything for now.'),
        h('p', { class: 'muted' }, 'Come back later to rediscover more of what you saved.'),
        h('div', { class: 'row' }, h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: () => d.close() }, 'Close'))));
      return;
    }
    d.replaceChildren(h('div', { class: 'inner' },
      h('h3', {}, 'Remember this?'),
      h('p', { class: 'muted', style: { margin: 0 } }, `Saved ${new Date(item.created).toLocaleDateString()}. Keep it, or let it go.`),
      card(item),
      h('div', { class: 'row' },
        h('button', { class: 'btn danger', onclick: async () => { await trashItem(item.id); await refresh(); idx++; show(); } }, 'Let it go'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn', onclick: () => d.close() }, 'Stop'),
        h('button', { class: 'btn primary', onclick: async () => { await updateItem(item.id, { bumped: Date.now() }); await refresh(); idx++; show(); } }, 'Keep'))));
    d.querySelector('.pin-media').onclick = () => { d.close(); openDetail(item.id); };
  };
  show();
  d.showModal();
}
$('open-serendipity').onclick = openSerendipity;
$('serendipity').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

// ---------- settings, export and import ----------

function download(name, content, type) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const stamp = () => new Date().toISOString().slice(0, 10);

async function exportJson() {
  const items = await allItems({ includeDeleted: true });
  const out = [];
  for (const i of items) out.push({ ...i, thumb: i.thumb ? await blobToDataUrl(i.thumb) : null });
  download(`custom-mind-${stamp()}.json`, JSON.stringify({ format: BACKUP_FORMAT, version: 1, exported: Date.now(), spaces: state.spaces, items: out }), 'application/json');
}

function exportCsv() {
  download(`custom-mind-${stamp()}.csv`, toCsv(state.items, state.spaces), 'text/csv');
}

async function importFile(file) {
  const text = await file.text();
  let items = [];
  let spaces = [];
  if (/\.json$/i.test(file.name) || text.trim().startsWith('{')) {
    const data = JSON.parse(text);
    if (data.format !== BACKUP_FORMAT) throw new Error('This JSON file is not a Custom Mind backup.');
    spaces = data.spaces || [];
    for (const i of data.items || []) items.push({ ...i, thumb: i.thumb ? await dataUrlToBlob(i.thumb) : null });
  } else if (/<!DOCTYPE NETSCAPE-Bookmark/i.test(text) || /\.html?$/i.test(file.name)) {
    items = itemsFromBookmarks(parseBookmarksHtml(text), { newId });
  } else {
    items = itemsFromCsvRows(parseCsv(text), { newId });
  }
  const existingUrls = new Set(state.items.map((i) => i.url).filter(Boolean));
  const existingIds = new Set([...state.items, ...state.trash].map((i) => i.id));
  let added = 0;
  for (const s of spaces) if (!state.spaces.some((x) => x.id === s.id)) await putSpace(s);
  for (const i of items) {
    if (existingIds.has(i.id) || (i.url && existingUrls.has(i.url))) continue;
    existingUrls.add(i.url);
    await putItem(i);
    added++;
  }
  await refresh();
  return { added, skipped: items.length - added };
}

async function openSettings() {
  const settings = await getSettings();
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const d = $('settings');
  const toggle = (key, label) => {
    const input = h('input', { type: 'checkbox', checked: !!settings[key], onchange: (e) => saveSettings({ [key]: e.target.checked }) });
    return h('label', {}, input, label);
  };
  const theme = h('select', { class: 'input', style: { width: 'auto' }, onchange: async (e) => { await saveSettings({ theme: e.target.value }); applyTheme(); } },
    ...['auto', 'light', 'dark'].map((v) => h('option', { value: v, selected: settings.theme === v }, v[0].toUpperCase() + v.slice(1))));
  const status = h('p', { class: 'muted', role: 'status' });
  const pending = state.items.filter((i) => i.needsEnrich).length;
  d.replaceChildren(h('div', { class: 'inner' },
    h('div', { class: 'row' }, h('h3', {}, 'Settings and backup'), h('span', { class: 'spacer' }), h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: () => d.close() }, '×')),
    h('section', {}, h('h4', { class: 'muted' }, 'Your mind'),
      h('p', { style: { margin: 0 } }, `${state.items.length} items, ${state.spaces.length} spaces, ${state.trash.length} in the trash.`,
        est ? ` Using ${(est.usage / 1048576).toFixed(1)} MB in this browser.` : ''),
      h('p', { class: 'muted', style: { margin: 0 } }, 'Everything is stored only in this browser profile. Export a backup now and then.')),
    h('section', {}, h('h4', { class: 'muted' }, 'Appearance and saving'),
      h('label', {}, 'Theme', theme),
      toggle('screenshotFallback', 'Use a screenshot as the preview when a page has no image')),
    h('section', {}, h('h4', { class: 'muted' }, 'On-device AI'),
      h('p', { class: 'muted', style: { margin: 0 } }, aiAvailable(state.ai)
        ? `Chrome's built-in AI is available (summaries: ${state.ai.summarizer}, tagging: ${state.ai.prompt}). Open any card to use it. Nothing leaves this computer.`
        : 'Chrome’s built-in AI is not available in this browser, so tags and summaries come from the local rules. Recent desktop Chrome on a capable computer adds on-device summaries and tag suggestions.')),
    h('section', {}, h('h4', { class: 'muted' }, 'Backup and export'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: exportJson }, 'Full backup (.json)'),
        h('button', { class: 'btn', onclick: exportCsv }, 'Spreadsheet (.csv)'))),
    h('section', {}, h('h4', { class: 'muted' }, 'Import'),
      h('p', { class: 'muted', style: { margin: 0 } }, 'A Custom Mind backup (.json), browser bookmarks exported as .html, or a .csv with title, url, content, note and tags columns.'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { $('file-input').accept = '.json,.csv,.html,.htm'; $('file-input').dataset.mode = 'import'; $('file-input').click(); } }, 'Choose file…'),
        pending ? h('button', { class: 'btn', onclick: (e) => enrichAll(e.target, status) }, `Fetch previews for ${pending} imported links`) : null),
      status),
    h('section', {}, h('h4', { class: 'muted' }, 'Trash'),
      h('div', { class: 'row' }, h('button', { class: 'btn danger', disabled: !state.trash.length, onclick: async () => {
        for (const i of state.trash) await deleteItemForever(i.id);
        await refresh(); d.close(); toast('Trash emptied');
      } }, 'Empty trash now'))),
    h('section', {}, h('h4', { class: 'muted' }, 'Shortcuts'),
      h('p', { class: 'muted', style: { margin: 0 } }, 'Ctrl+Shift+S (⌘⇧S on Mac) saves the current page. Ctrl+Shift+Y opens the save popup. Type “cm” and a space in the address bar to search your mind. Press / here to search. Change shortcuts at chrome://extensions/shortcuts.')),
  ));
  d.showModal();
}
$('open-settings').onclick = openSettings;
$('settings').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

async function enrichAll(btn, status) {
  btn.disabled = true;
  const todo = state.items.filter((i) => i.needsEnrich);
  let done = 0;
  for (const item of todo) {
    status.textContent = `Fetching ${done + 1} of ${todo.length}…`;
    try {
      const res = await fetch(item.url, { credentials: 'omit' });
      const meta = parseHtmlMeta(await res.text(), item.url);
      const fresh = await buildPage(meta);
      await putItem({ ...fresh, id: item.id, url: item.url, title: meta.title || item.title, created: item.created, bumped: item.bumped,
        tags: mergeTags(fresh.tags, item.tags.filter((t) => !t.auto)), note: item.note, spaces: item.spaces, pinned: item.pinned, needsEnrich: false });
    } catch {
      await updateItem(item.id, { needsEnrich: false });
    }
    done++;
  }
  status.textContent = `Fetched ${done} previews.`;
  await refresh();
}

// ---------- drop, paste and file saving ----------

$('file-input').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (e.target.dataset.mode === 'import') {
    for (const f of files) {
      try {
        const { added, skipped } = await importFile(f);
        toast(`Imported ${added} item${added === 1 ? '' : 's'}${skipped ? `, skipped ${skipped} already saved` : ''}`);
      } catch (err) { toast(`Import failed: ${err.message || err}`); }
    }
  }
});

async function saveDropped(dt) {
  let saved = 0;
  for (const f of dt.files || []) {
    if (f.type.startsWith('image/')) { await saveImage({ blob: f, pageTitle: f.name.replace(/\.[^.]+$/, '') }); saved++; }
    else if (f.type.startsWith('text/') || /\.(md|txt)$/i.test(f.name)) { await saveNote({ text: await f.text() }); saved++; }
  }
  if (!saved) {
    const url = dt.getData('text/uri-list')?.split('\n').find((l) => /^https?:/.test(l));
    const text = dt.getData('text/plain');
    if (url) {
      try {
        const res = await fetch(url, { credentials: 'omit' });
        const type = res.headers.get('content-type') || '';
        if (type.startsWith('image/')) await saveImage({ src: url, pageUrl: url });
        else await savePage(parseHtmlMeta(await res.text(), url));
      } catch { await savePage({ url, title: url }); }
      saved++;
    } else if (text?.trim()) { await saveNote({ text }); saved++; }
  }
  if (saved) { await refresh(); toast(`Saved ${saved} item${saved === 1 ? '' : 's'}`); }
}

let dragDepth = 0;
document.addEventListener('dragenter', (e) => { if (e.dataTransfer?.types?.length) { dragDepth++; $('drop-hint').hidden = false; } });
document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop-hint').hidden = true; } });
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('drop-hint').hidden = true;
  saveDropped(e.dataTransfer);
});
document.addEventListener('paste', (e) => {
  if (e.target.closest('input, textarea')) return;
  const files = [...(e.clipboardData?.files || [])];
  if (files.length) { e.preventDefault(); saveDropped(e.clipboardData); }
});

// ---------- toast ----------

let toastTimer;
function toast(text, actionLabel, action) {
  const el = $('toast');
  el.replaceChildren(...[h('span', {}, text), actionLabel ? h('button', { onclick: () => { el.hidden = true; action(); } }, actionLabel) : null].filter(Boolean));
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 4000);
}

// ---------- navigation ----------

function setView(view) {
  state.view = view;
  state.type = null;
  state.color = null;
  render();
  window.scrollTo({ top: 0 });
}

function setQuery(q) {
  state.q = q;
  $('q').value = q;
  const url = new URL(location.href);
  if (q) url.searchParams.set('q', q); else url.searchParams.delete('q');
  history.replaceState(null, '', url);
  render();
}

for (const b of document.querySelectorAll('.tab[data-view], .menu [data-view]')) b.addEventListener('click', () => { closeMenu(); setView(b.dataset.view); });

// ---------- header menu, filters and tab scrolling ----------

function closeMenu() {
  $('menu').hidden = true;
  $('open-menu').setAttribute('aria-expanded', 'false');
}
$('open-menu').addEventListener('click', (e) => {
  e.stopPropagation();
  const open = $('menu').hidden;
  $('menu').hidden = !open;
  $('open-menu').setAttribute('aria-expanded', String(open));
});
document.addEventListener('click', (e) => { if (!e.target.closest('.menu-wrap')) closeMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
$('menu').addEventListener('click', (e) => { if (e.target.closest('button')) closeMenu(); });
$('open-filters').onclick = () => toggleFilters();
$('tabs').addEventListener('scroll', updateTabsArrow, { passive: true });
window.addEventListener('resize', updateTabsArrow);
$('tabs-next').onclick = () => $('tabs').scrollBy({ left: 320 });

let qTimer;
$('q').addEventListener('input', (e) => {
  clearTimeout(qTimer);
  qTimer = setTimeout(() => setQuery(e.target.value), 120);
});
$('q').addEventListener('keydown', (e) => { if (e.key === 'Escape') { setQuery(''); e.target.blur(); } });
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.target.closest('input, textarea, select') && !document.querySelector('dialog[open]')) {
    e.preventDefault();
    $('q').focus();
  }
});

async function refresh() {
  await load();
  render();
}

let changeTimer;
onChange(() => {
  clearTimeout(changeTimer);
  changeTimer = setTimeout(async () => {
    await refresh();
    if (detailId) { const it = await getItem(detailId); if (it && !document.activeElement?.closest('#detail')) renderDetail(it); }
  }, 150);
});

window.addEventListener('hashchange', () => {
  const id = location.hash.match(/item=([\w-]+)/)?.[1];
  if (id) openDetail(id);
});

// ---------- start ----------

(async function main() {
  await applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  await purgeTrash().catch(() => {});
  $('q').value = state.q;
  await refresh();
  const id = location.hash.match(/item=([\w-]+)/)?.[1];
  if (id) openDetail(id);
  state.ai = await aiStatus();
  if (location.hash === '#settings') openSettings();
})();

// Exposed for debugging from the console.
window.customMind = { state, refresh, retag };
