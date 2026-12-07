# Custom Mind

A private, auto-organised place for everything you save from the web: pages, articles, images, quotes and notes. It works like [mymind](https://mymind.com) but runs entirely in your own browser. There's no account, no server and no sync. Your data never leaves your browser profile.

![Your mind](docs/screenshots/grid.png)

## What it does

**Saving**
- Click the toolbar button, or press **Ctrl+Shift+S** (⌘⇧S on Mac), to save the current page. A popup lets you add tags or a note.
- Right-click to save a **highlighted quote**, an **image** or a **link** without opening it.
- In your mind, write **notes**, drop or paste **images**, drop links and text files.
- Saving the same page again moves it back to the top instead of making a duplicate.

**Automatic organisation, no folders needed**
- Every save is classified as an article, recipe, product, video, music, book, code, post, design, image, quote or note. It uses the page's structured data, its type and its domain.
- Tags are added automatically from the title, description and text. Your own tags are shown in a different colour and are never removed by re-tagging.
- A summary comes from the page description or its first sentences.
- Images get a colour palette, so you can search by colour.
- Articles are saved as clean, readable text, so you can read them later without ads.
- **Optional on-device AI**: in recent desktop Chrome with built-in AI turned on, any card can get an AI summary and suggested tags. The model runs on your computer.

**Finding things**
- One search box: `sourdough`, `"exact phrase"`, `-exclude`, `tag:design`, `type:recipe`, `color:blue`, `domain:nytimes.com`, `space:kitchen`, `is:pinned`, `is:done`, `after:2026-01-01`, `before:2026-06-01`, `a || b`, and `pre*` wildcards.
- Type and colour filters appear above the grid.
- Search from the address bar: type **`cm`**, a space, then your query.

**Views**
- A clean, image-first layout: a centred search bar, a row of tabs for your views and spaces, and an edge-to-edge masonry grid of pins in staggered heights with captions underneath. Hover a pin to see its source.
- **All** of your saves.
- **Top of mind**: items you pin.
- **Reading list**: articles, videos, books and music you haven't marked done.
- **Spaces**: collections you fill by hand, or **smart spaces** that fill themselves from a search rule (for example `type:recipe || tag:baking`).
- **Serendipity**: rediscover old saves one at a time, then keep them or let them go.
- **Linked cards**: write `[[Card title]]` in a note to link two cards. Both sides show the link.
- **Trash** keeps deleted items for 30 days. Find it, Serendipity and Settings in the menu at the top right.
- Write a note from the ⋯ menu at the top right. Narrow results by typing filters like `type:recipe` or `color:blue` in the search bar.

![A card opened](docs/screenshots/detail.png)

**Your data**
- Full backup and restore as `.json`, including images.
- Export to `.csv` for spreadsheets.
- Import browser bookmarks (the `.html` file every browser exports, with folders turned into tags), a Custom Mind backup, or any `.csv` with title, url, content, note and tags columns. After importing bookmarks, "Fetch previews" pulls their images and descriptions.

## Install (Chrome, Edge, Brave, Arc)

1. Download or clone this repository.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the repository folder (the one with `manifest.json`).
4. Pin the extension and click it on any page. Open your mind from the popup, or right-click the toolbar icon and choose **Open my mind**.

Change the keyboard shortcuts at `chrome://extensions/shortcuts`.

## Permissions and privacy

| Permission | Why |
| --- | --- |
| Read and change data on all sites | Reads the page you save and downloads its preview image, so previews keep working offline. Nothing is read until you save. |
| `activeTab`, `scripting` | Extracts the title, description and article text of the page you save. |
| `contextMenus` | The right-click "Save … to Custom Mind" items. |
| `storage`, `unlimitedStorage` | Stores your mind in IndexedDB in this browser profile. |

There's no analytics, no server and no account. Back up with **Settings and backup → Full backup** if you want a copy outside the browser.

## Development

No build step. The extension is plain JavaScript modules loaded directly by the browser.

```
manifest.json          Manifest V3
src/background.js      service worker: context menus, shortcut, omnibox, saving
src/lib/               storage, extraction, tagging, colour, search, import/export, AI
src/popup/             the toolbar popup
src/mind/              the main "my mind" page
tests/                 unit tests (node --test)
scripts/make_icons.py  draws the icons
```

```
npm test        # unit tests, Node 20+
npm run zip     # package for the Chrome Web Store
```

## About mymind

[docs/mymind-research.md](docs/mymind-research.md) has notes on what mymind offers: its features, browser extension, public API (beta), access keys and import/export. This project shares no code, branding or assets with mymind.
