// Applies the theme setting (auto, light or dark) to the page.
export async function applyTheme() {
  const { settings } = await chrome.storage.local.get('settings');
  const pref = settings?.theme || 'auto';
  const dark = pref === 'dark' || (pref === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
