# mymind research (Dec 2026)

## What mymind is
A private "extension for your mind": save bookmarks, articles (full text, reader view), images, quotes/highlights, notes, PDFs. AI classifies each item (article, product, book, recipe…), writes a summary and auto-tags it. No folders needed; search by keyword, colour, brand, date or visual cues. Smart Spaces auto-sort items, Serendipity resurfaces old items, Top of Mind pins priorities, notes have bidirectional links. No social features, ads or collaboration. Apps: iOS, Android, macOS; web app at access.mymind.com.

## Official browser extension (Chrome/Edge/Safari, v3.3.0, Jun 2026, ~90k users)
- One click (or Cmd+Shift+S) saves the current page/article
- Highlight text then right-click to save a quote
- Right-click any image to save it
- Omnibox search: type `mm` + Space + query
- Requires a mymind account

## Public API (Beta, v0.7.0 on 2026-06-14; alpha since 2026-04-27)
Docs: https://access.mymind.com/api · Base URL `https://api.mymind.com`

### Auth
- Create **access keys** at https://access.mymind.com/extensions. Each key = `kid` + base64 256-bit `secret`, shown once.
- Every request carries a **fresh HS256 JWT** as `Authorization: Bearer <jwt>`: header `{alg:HS256, kid}`, claims `{path, method, iat, exp}` (exp ≈ iat+300). Token is bound to path+method.
- `User-Agent` required on every request; `Content-Type: application/json` for JSON bodies.
- Access levels: **Read only** or **Full access**. Content scopes: Everything / Non-sensitive (scope not enforced yet).
- Secret must stay on the device where it was created.

### Resources
- **Objects** (`/objects`): list (`q`, `id`, `spaceId`, `similarTo`, `contentAs=native|text/markdown`, `limit` ≤10000, JSONL streaming), create from exactly one of `url` / `content` / `blob` (multipart, ≤64 MB) plus `title`, `tags`, `spaces`, `notes`; get, blob, content (markdown/prose+json/html), screenshot, thumbnail (`size=WxH`), PATCH (`title`, `summary`, `completed`), notes CRUD, tags add/remove, spaces add, pin/unpin, soft delete (30 days) + restore.
- Object fields: `id, title, summary (AI), content, blob, screenshot, mainEntity (@type = kind), tags[{name, flags}], spaces, notes, source{url}, bumped, created, modified, deleted, embeddings`.
- **Spaces** (`/spaces`): CRUD, add/remove objects, name unique, ≤10,000 objects/space, ≤100 spaces/object.
- **Tags** (`/tags`): list only; created implicitly. `flags` bitmask: 2 = AI, 8 = Manual.
- **Search** (`/search`): `q` (terms, "phrases", `&&`, `||`, `-`, `*`, `field:value` for tag/type/title/author/domain/action/completed/created/bumped/published), `semantic`, `semanticBoost`, `similarTo`, `rerank`; returns `matches[{id, score, semanticScore}]`.
- Also: Links, Sessions, Convert, Entities (WIP).
- Errors: RFC 9457 `application/problem+json`.

### Rate limits (credits; burst per 5 min / sustained per 30 days)
Guest 1k/10k · Bookmarker 2.5k/25k · Student of Life 5k/50k · Mastermind 10k/100k. Headers `RateLimit-Policy`, `RateLimit`, `RateLimit-Cost`; back off on 429. Storage 1–200 GB by plan.

### Terms
Personal, non-commercial use. Don't rely on undocumented endpoints, don't publish signed CDN URLs, honour rate limits. Contact support@mymind.com to publish a client for other users.

### Also
- MCP server + Claude/ChatGPT connections announced as public beta (https://x.com/mymind/status/2069513313159893330).
- SDKs for JS/Python/Ruby/PHP/C#/Swift (marked WIP); GitHub `mymindcorp/api`.

## Import / export
- **Export**: desktop Chrome/Edge only. Account → "Export my mind": files (images, PDFs) copied individually + one `cards.csv` with notes, quotes, bookmark links and highlights.
- **Import**: none (no bulk import). The API's `POST /objects` is the only practical way in.

## Sources
https://mymind.com · https://access.mymind.com/api · /api/authentication · /api/access-control · /api/objects · /api/spaces · /api/tags · /api/search · /api/rate-limits · /api/changelog · /api/terms · https://mymind.helpscoutdocs.com/article/18-can-i-export · https://mymind.com/import-feature · Chrome Web Store listing
