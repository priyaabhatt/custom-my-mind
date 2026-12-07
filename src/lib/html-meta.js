// Minimal metadata extraction from raw HTML, for saving a link without opening it.
// The service worker has no DOMParser, so this uses regular expressions.

function decode(s = '') {
  return s
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/\s+/g, ' ').trim();
}

function metaContent(html, key) {
  const re = new RegExp(`<meta\\b[^>]*(?:property|name)\\s*=\\s*["']${key}["'][^>]*>`, 'i');
  const tag = html.match(re)?.[0];
  return tag ? decode(tag.match(/content\s*=\s*["']([^"']*)["']/i)?.[1] || '') : '';
}

export function parseHtmlMeta(html, url) {
  const abs = (u) => { try { return u ? new URL(u, url).href : ''; } catch { return ''; } };
  const ldTypes = [...html.matchAll(/"@type"\s*:\s*"([^"]+)"/g)].map((m) => m[1]);
  const text = decode(
    (html.match(/<body[\s\S]*<\/body>/i)?.[0] || '')
      .replace(/<(script|style|nav|footer|header|noscript)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/(p|h\d|li|div)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  ).slice(0, 50000);
  return {
    url,
    title: metaContent(html, 'og:title') || decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '') || url,
    description: metaContent(html, 'og:description') || metaContent(html, 'description'),
    siteName: metaContent(html, 'og:site_name'),
    image: abs(metaContent(html, 'og:image') || metaContent(html, 'twitter:image')),
    ogType: metaContent(html, 'og:type'),
    author: metaContent(html, 'author'),
    price: metaContent(html, 'product:price:amount'),
    favicon: abs(html.match(/<link\b[^>]*rel=["'][^"']*icon[^"']*["'][^>]*>/i)?.[0]?.match(/href=["']([^"']+)["']/i)?.[1] || '/favicon.ico'),
    ldTypes,
    text,
  };
}
