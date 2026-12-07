// Runs inside the web page through chrome.scripting.executeScript.
// It must stay self-contained: no imports and no references to outer scope.

export function extractPage() {
  const meta = (sel) => document.querySelector(sel)?.getAttribute('content')?.trim() || '';
  const abs = (u) => {
    try { return u ? new URL(u, location.href).href : ''; } catch { return ''; }
  };

  // JSON-LD: collect @type values and a few useful fields.
  const ldTypes = [];
  let ld = {};
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data = JSON.parse(s.textContent);
      const nodes = [].concat(data['@graph'] || data);
      for (const n of nodes) {
        if (!n || typeof n !== 'object') continue;
        const t = [].concat(n['@type'] || []);
        ldTypes.push(...t);
        if (!ld['@type'] && t.some((x) => /Recipe|Product|Book|Article|Video|Music|Movie/i.test(x))) ld = n;
      }
    } catch { /* ignore bad JSON-LD */ }
  }

  const ldImage = (() => {
    const img = ld.image;
    if (!img) return '';
    if (typeof img === 'string') return img;
    if (Array.isArray(img)) return typeof img[0] === 'string' ? img[0] : img[0]?.url || '';
    return img.url || '';
  })();

  const author = meta('meta[name="author"]') || meta('meta[property="article:author"]') ||
    (typeof ld.author === 'string' ? ld.author : [].concat(ld.author || [])[0]?.name || '');

  const offers = [].concat(ld.offers || [])[0];
  const price = offers?.price
    ? `${offers.priceCurrency || ''} ${offers.price}`.trim()
    : (meta('meta[property="product:price:amount"]')
      ? `${meta('meta[property="product:price:currency"]')} ${meta('meta[property="product:price:amount"]')}`.trim()
      : '');

  // Readable text: the container with the most paragraph text.
  function readableText() {
    const candidates = [...document.querySelectorAll('article, main, [role="main"], .post, .entry-content, .article-body, #content, body')];
    let best = null;
    let bestLen = 0;
    for (const el of candidates) {
      const len = [...el.querySelectorAll('p')].reduce((n, p) => n + p.innerText.trim().length, 0);
      if (len > bestLen * 1.2) { best = el; bestLen = len; }
    }
    if (!best) return '';
    return [...best.querySelectorAll('h1, h2, h3, p, li, blockquote')]
      .filter((el) => !el.closest('nav, footer, aside, header, form, [aria-hidden="true"]'))
      .map((el) => {
        const t = el.innerText.replace(/\s+/g, ' ').trim();
        if (!t) return '';
        if (/^H[1-3]$/.test(el.tagName)) return `${'#'.repeat(+el.tagName[1])} ${t}`;
        if (el.tagName === 'LI') return `- ${t}`;
        if (el.tagName === 'BLOCKQUOTE') return `> ${t}`;
        return t;
      })
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 200000);
  }

  // Largest visible image, as a fallback preview.
  function biggestImage() {
    let best = null;
    let area = 0;
    for (const img of document.images) {
      const a = img.naturalWidth * img.naturalHeight;
      if (a > area && img.naturalWidth >= 200 && img.naturalHeight >= 150) { best = img; area = a; }
    }
    return best ? abs(best.currentSrc || best.src) : '';
  }

  const title = meta('meta[property="og:title"]') || document.title || ld.name || ld.headline || location.href;
  return {
    url: location.href,
    canonical: abs(document.querySelector('link[rel="canonical"]')?.getAttribute('href')),
    title: title.trim(),
    description: meta('meta[property="og:description"]') || meta('meta[name="description"]') || ld.description || '',
    siteName: meta('meta[property="og:site_name"]') || location.hostname.replace(/^www\./, ''),
    image: abs(meta('meta[property="og:image"]') || meta('meta[name="twitter:image"]') || ldImage) || biggestImage(),
    ogType: meta('meta[property="og:type"]'),
    ldTypes,
    author: author || '',
    published: meta('meta[property="article:published_time"]') || ld.datePublished || '',
    price,
    favicon: abs(document.querySelector('link[rel~="icon"]')?.getAttribute('href') || '/favicon.ico'),
    lang: document.documentElement.lang || '',
    selection: String(window.getSelection() || '').trim(),
    text: readableText(),
  };
}
