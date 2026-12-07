// IndexedDB storage shared by the service worker and the extension pages.
// Every extension page and the service worker share one origin, so they see the same database.

const DB_NAME = 'custom-mind';
const DB_VERSION = 1;
const TRASH_DAYS = 30;

let dbPromise;

// Tell every open extension page that data changed (saves from the service worker included).
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('custom-mind') : null;
export function onChange(fn) {
  channel?.addEventListener('message', (e) => fn(e.data));
}
function notify(detail) {
  try { channel?.postMessage(detail); } catch { /* ignore */ }
}

export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('items')) {
        const items = db.createObjectStore('items', { keyPath: 'id' });
        items.createIndex('url', 'url', { unique: false });
        items.createIndex('bumped', 'bumped', { unique: false });
      }
      if (!db.objectStoreNames.contains('spaces')) {
        db.createObjectStore('spaces', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function promisify(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(name, mode = 'readonly') {
  const db = await openDb();
  return db.transaction(name, mode).objectStore(name);
}

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ---------- items ----------

export async function allItems({ includeDeleted = false } = {}) {
  const items = await promisify((await store('items')).getAll());
  return items
    .filter((i) => includeDeleted || !i.deleted)
    .sort((a, b) => b.bumped - a.bumped);
}

export async function getItem(id) {
  return promisify((await store('items')).get(id));
}

export async function findByUrl(url) {
  if (!url) return null;
  const matches = await promisify((await store('items')).index('url').getAll(url));
  return matches.find((i) => !i.deleted) || null;
}

export async function putItem(item) {
  item.modified = Date.now();
  await promisify((await store('items', 'readwrite')).put(item));
  notify({ kind: 'item', id: item.id });
  return item;
}

export async function updateItem(id, patch) {
  const item = await getItem(id);
  if (!item) throw new Error('Item not found');
  Object.assign(item, typeof patch === 'function' ? patch(item) : patch);
  return putItem(item);
}

export async function trashItem(id) {
  return updateItem(id, { deleted: Date.now() });
}

export async function restoreItem(id) {
  return updateItem(id, { deleted: null });
}

export async function deleteItemForever(id) {
  await promisify((await store('items', 'readwrite')).delete(id));
  notify({ kind: 'item', id });
}

/** Permanently remove items that have been in the trash longer than 30 days. */
export async function purgeTrash(now = Date.now()) {
  const cutoff = now - TRASH_DAYS * 24 * 60 * 60 * 1000;
  const items = await allItems({ includeDeleted: true });
  const old = items.filter((i) => i.deleted && i.deleted < cutoff);
  for (const i of old) await deleteItemForever(i.id);
  return old.length;
}

// ---------- spaces ----------

export async function allSpaces() {
  const spaces = await promisify((await store('spaces')).getAll());
  return spaces.sort((a, b) => a.name.localeCompare(b.name));
}

export async function putSpace(space) {
  await promisify((await store('spaces', 'readwrite')).put(space));
  notify({ kind: 'space', id: space.id });
  return space;
}

export async function deleteSpace(id) {
  await promisify((await store('spaces', 'readwrite')).delete(id));
  const items = await allItems({ includeDeleted: true });
  for (const i of items) {
    if (i.spaces?.includes(id)) {
      i.spaces = i.spaces.filter((s) => s !== id);
      await putItem(i);
    }
  }
}

// ---------- settings (chrome.storage.local) ----------

const DEFAULT_SETTINGS = {
  screenshotFallback: true,
  onDeviceAi: true,
  theme: 'auto',
};

export async function getSettings() {
  const stored = await chrome.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...(stored.settings || {}) };
}

export async function saveSettings(patch) {
  const settings = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ settings });
  return settings;
}
