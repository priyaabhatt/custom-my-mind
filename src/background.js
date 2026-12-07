// Service worker: context menus, keyboard shortcut, omnibox and save requests from the popup.

import { extractPage } from './lib/extract.js';
import { parseHtmlMeta } from './lib/html-meta.js';
import { savePage, saveImage, saveQuote } from './lib/save.js';
import { allItems, allSpaces, getSettings, purgeTrash } from './lib/db.js';
import { search } from './lib/query.js';
import { TYPE_LABELS } from './lib/tagger.js';

const MIND_URL = chrome.runtime.getURL('src/mind/mind.html');

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'save-page', title: 'Save page to Custom Mind', contexts: ['page'] });
    chrome.contextMenus.create({ id: 'save-quote', title: 'Save quote to Custom Mind', contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'save-image', title: 'Save image to Custom Mind', contexts: ['image'] });
    chrome.contextMenus.create({ id: 'save-link', title: 'Save link to Custom Mind', contexts: ['link'] });
    chrome.contextMenus.create({ id: 'open-mind', title: 'Open my mind', contexts: ['action'] });
  });
  purgeTrash().catch(() => {});
});

chrome.runtime.onStartup.addListener(() => purgeTrash().catch(() => {}));

// ---------- feedback ----------

async function flash(tabId, ok, text) {
  if (tabId == null) return;
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: ok ? '#2f7d5b' : '#b3261e' });
    await chrome.action.setBadgeText({ tabId, text: text || (ok ? '✓' : '!') });
    setTimeout(() => chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {}), 2500);
  } catch { /* tab may be gone */ }
}

// ---------- saving ----------

const isRestricted = (url = '') => !/^https?:|^file:/.test(url) || /^https:\/\/chromewebstore\.google\.com/.test(url);

async function extractFromTab(tab) {
  if (isRestricted(tab.url)) return { url: tab.url, title: tab.title || tab.url };
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractPage });
    return res?.result || { url: tab.url, title: tab.title };
  } catch (e) {
    console.warn('Custom Mind: extraction failed', e);
    return { url: tab.url, title: tab.title };
  }
}

async function screenshotOf(tab) {
  const settings = await getSettings();
  if (!settings.screenshotFallback || !tab.active || isRestricted(tab.url)) return null;
  try {
    return await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 70 });
  } catch {
    return null;
  }
}

export async function saveTab(tab, opts = {}) {
  if (!/^https?:|^file:/.test(tab.url || '')) throw new Error('Browser pages like this one can’t be saved.');
  const meta = await extractFromTab(tab);
  const screenshot = meta.image ? null : await screenshotOf(tab);
  return savePage(meta, { ...opts, screenshot });
}

async function saveLink(url) {
  let meta = { url, title: url };
  try {
    const res = await fetch(url, { credentials: 'omit' });
    const type = res.headers.get('content-type') || '';
    if (type.includes('text/html')) meta = parseHtmlMeta(await res.text(), url);
    else if (type.startsWith('image/')) return saveImage({ src: url, pageUrl: url });
  } catch (e) {
    console.warn('Custom Mind: could not fetch link', e);
  }
  return savePage(meta);
}

async function run(tabId, fn) {
  try {
    const result = await fn();
    await flash(tabId, true, result?.existed ? '↑' : '✓');
    return result;
  } catch (e) {
    console.error('Custom Mind: save failed', e);
    await flash(tabId, false);
    throw e;
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const tabId = tab?.id;
  switch (info.menuItemId) {
    case 'save-page': run(tabId, () => saveTab(tab)); break;
    case 'save-quote':
      run(tabId, async () => {
        let author = '';
        try {
          const meta = await extractFromTab(tab);
          author = meta.author || '';
          // Prefer the page's own selection: it keeps line breaks that selectionText drops.
          if (meta.selection && meta.selection.length >= info.selectionText.length) info.selectionText = meta.selection;
        } catch { /* use what the menu gave us */ }
        return saveQuote({ text: info.selectionText, pageUrl: info.pageUrl || tab?.url, pageTitle: tab?.title, author });
      });
      break;
    case 'save-image': run(tabId, () => saveImage({ src: info.srcUrl, pageUrl: info.pageUrl, pageTitle: tab?.title })); break;
    case 'save-link': run(tabId, () => saveLink(info.linkUrl)); break;
    case 'open-mind': chrome.tabs.create({ url: MIND_URL }); break;
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'save-page') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) run(tab.id, () => saveTab(tab));
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'save-tab') {
    chrome.tabs.get(msg.tabId)
      .then((tab) => run(tab.id, () => saveTab(tab, { note: msg.note, tags: msg.tags, spaces: msg.spaces })))
      .then((r) => sendResponse({ ok: true, id: r.item.id, existed: r.existed, title: r.item.title, type: r.item.type }))
      .catch((e) => sendResponse({ ok: false, error: String(e?.message || e) }));
    return true;
  }
  return false;
});

// ---------- omnibox: "cm <query>" ----------

const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

chrome.omnibox.setDefaultSuggestion({ description: 'Search your mind for <match>%s</match>' });

chrome.omnibox.onInputChanged.addListener(async (text, suggest) => {
  const [items, spaces] = await Promise.all([allItems(), allSpaces()]);
  const results = search(items, text, { spaces }).slice(0, 6);
  suggest(results.map((i) => ({
    content: i.url || `${MIND_URL}#item=${i.id}`,
    description: `${xml(i.title || 'Untitled')} <dim>· ${xml(TYPE_LABELS[i.type] || i.type)}${i.domain ? ' · ' + xml(i.domain) : ''}</dim>`,
  })));
});

chrome.omnibox.onInputEntered.addListener((text, disposition) => {
  const url = /^(https?:|chrome-extension:)/.test(text) ? text : `${MIND_URL}?q=${encodeURIComponent(text)}`;
  if (disposition === 'currentTab') chrome.tabs.update({ url });
  else chrome.tabs.create({ url, active: disposition === 'newForegroundTab' });
});
