import { getItem, putItem, trashItem } from '../lib/db.js';
import { mergeTags, TYPE_LABELS } from '../lib/tagger.js';
import { applyTheme } from '../theme.js';

const $ = (id) => document.getElementById(id);
let item = null;

function setStatus(text, kind) {
  $('status-text').textContent = text;
  $('status').className = `status ${kind || ''}`;
}

function renderTags() {
  const box = $('tags');
  box.replaceChildren(...item.tags.map((t) => {
    const el = document.createElement('span');
    el.className = `tag ${t.auto ? '' : 'manual'}`;
    el.textContent = t.name;
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = '×';
    x.setAttribute('aria-label', `Remove tag ${t.name}`);
    x.onclick = async () => {
      item.tags = item.tags.filter((o) => o.name !== t.name);
      await putItem(item);
      renderTags();
    };
    el.append(x);
    return el;
  }));
}

function render() {
  $('preview').hidden = false;
  $('form').hidden = false;
  $('type').textContent = TYPE_LABELS[item.type] || item.type;
  $('title').textContent = item.title;
  $('domain').textContent = item.domain || '';
  if (item.thumb) $('thumb').style.backgroundImage = `url(${URL.createObjectURL(item.thumb)})`;
  else if (item.favicon) $('thumb').style.backgroundImage = `url(${item.favicon})`;
  renderTags();
  $('note').value = item.note || '';
}

async function commit() {
  if (!item) return;
  const tags = $('tag-input').value.split(',').map((s) => s.trim()).filter(Boolean).map((name) => ({ name, auto: false }));
  item.tags = mergeTags(item.tags, tags);
  item.note = $('note').value.trim();
  await putItem(item);
}

async function main() {
  await applyTheme();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return setStatus('No tab to save', 'err');
  const res = await chrome.runtime.sendMessage({ type: 'save-tab', tabId: tab.id });
  if (!res?.ok) return setStatus(`Couldn't save this page. ${res?.error || ''}`, 'err');
  item = await getItem(res.id);
  setStatus(res.existed ? 'Already in your mind, moved to the top' : 'Saved to your mind', 'ok');
  render();
  $('note').focus();
}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await commit();
  window.close();
});
$('note').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('form').requestSubmit();
});
$('tag-input').addEventListener('keydown', async (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    await commit();
    $('tag-input').value = '';
    renderTags();
  }
});
$('open').onclick = async () => {
  await commit();
  chrome.tabs.create({ url: chrome.runtime.getURL('src/mind/mind.html') });
  window.close();
};
$('undo').onclick = async () => {
  if (item) await trashItem(item.id);
  setStatus('Removed. It is in the trash for 30 days.', '');
  $('form').hidden = true;
  $('preview').hidden = true;
  $('tags').replaceChildren();
};
window.addEventListener('blur', () => commit());

main().catch((e) => setStatus(String(e.message || e), 'err'));
