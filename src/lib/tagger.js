// Local, rule-based classification and tagging. No network, no model.

const STOPWORDS = new Set(`a about above after again against all also am an and any are as at be because been before
being below between both but by can could did do does doing down during each few for from further get gets got had has
have having he her here hers herself him himself his how i if in into is it its itself just like make more most my
myself new no nor not now of off on once one only or other our ours ourselves out over own same she should so some
such than that the their theirs them themselves then there these they this those through to too under until up us
use used using very via was we were what when where which while who whom why will with would you your yours yourself
yourselves www com http https html amp quot nbsp read more may also us its it's i'm we're you're don't can't
said says first two three way well many much even back still see know need want time year years day days today
here's that's what's let's every within without across around another really thing things make made www.`.split(/\s+/));

const DOMAIN_TYPES = [
  [/(^|\.)(youtube\.com|youtu\.be|vimeo\.com|twitch\.tv|tiktok\.com|dailymotion\.com)$/, 'video'],
  [/(^|\.)(spotify\.com|soundcloud\.com|bandcamp\.com|music\.apple\.com)$/, 'music'],
  [/(^|\.)(github\.com|gitlab\.com|codepen\.io|stackoverflow\.com|npmjs\.com|codesandbox\.io)$/, 'code'],
  [/(^|\.)(twitter\.com|x\.com|instagram\.com|threads\.net|bsky\.app|mastodon\.social|reddit\.com|linkedin\.com|pinterest\.com)$/, 'social'],
  [/(^|\.)(goodreads\.com|openlibrary\.org|books\.google\.com)$/, 'book'],
  [/(^|\.)(amazon\.[a-z.]+|etsy\.com|ebay\.[a-z.]+|shopify\.com|ikea\.com)$/, 'product'],
  [/(^|\.)(allrecipes\.com|bonappetit\.com|seriouseats\.com|nytcooking\.com|cooking\.nytimes\.com|epicurious\.com)$/, 'recipe'],
  [/(^|\.)(dribbble\.com|behance\.net|figma\.com|are\.na)$/, 'design'],
];

const LD_TYPES = [
  [/Recipe/i, 'recipe'],
  [/Product|Offer/i, 'product'],
  [/^Book$/i, 'book'],
  [/Movie|TVSeries/i, 'movie'],
  [/VideoObject/i, 'video'],
  [/MusicRecording|MusicAlbum/i, 'music'],
  [/Article|BlogPosting|NewsArticle|Report/i, 'article'],
];

export const TYPE_LABELS = {
  article: 'Article', product: 'Product', recipe: 'Recipe', video: 'Video', music: 'Music', book: 'Book',
  movie: 'Movie', code: 'Code', social: 'Post', design: 'Design', image: 'Image', quote: 'Quote', note: 'Note',
  pdf: 'PDF', website: 'Website',
};

export function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

/** Decide what kind of thing a saved page is. */
export function classify({ url = '', ogType = '', ldTypes = [], price = '', text = '' } = {}) {
  if (/\.pdf($|\?)/i.test(url)) return 'pdf';
  if (/\.(png|jpe?g|gif|webp|avif|svg)($|\?)/i.test(url)) return 'image';
  for (const [re, type] of LD_TYPES) if (ldTypes.some((t) => re.test(t))) return type;
  const domain = domainOf(url);
  for (const [re, type] of DOMAIN_TYPES) if (re.test(domain)) return type;
  if (/video/i.test(ogType)) return 'video';
  if (/music/i.test(ogType)) return 'music';
  if (/book/i.test(ogType)) return 'book';
  if (/product/i.test(ogType) || price) return 'product';
  if (/article/i.test(ogType)) return 'article';
  if (text.split(/\s+/).length > 400) return 'article';
  return 'website';
}

function words(s) {
  return (s || '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .match(/[\p{L}][\p{L}\p{N}'-]{2,}/gu) || [];
}

/** Pick the most characteristic words of a text, weighting the title and description. */
export function keywords({ title = '', description = '', text = '' } = {}, max = 5) {
  const counts = new Map();
  const add = (s, weight) => {
    for (let w of words(s)) {
      w = w.replace(/^['-]+|['-]+$/g, '').replace(/'s$/, '');
      if (w.length < 3 || STOPWORDS.has(w) || /^\d+$/.test(w)) continue;
      counts.set(w, (counts.get(w) || 0) + weight);
    }
  };
  add(title, 4);
  add(description, 2);
  add(text.slice(0, 6000), 1);
  return [...counts.entries()]
    .filter(([, n]) => n >= 3)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([w]) => w);
}

/** A short summary: the description, or the first sentences of the text. */
export function summarize({ description = '', text = '' } = {}, maxLen = 280) {
  const clean = (s) => s.replace(/^#+\s.*$/gm, '').replace(/\s+/g, ' ').trim();
  let s = clean(description);
  if (s.length < 60) {
    const body = clean(text);
    const sentences = body.match(/[^.!?]+[.!?]+/g) || (body ? [body] : []);
    s = '';
    for (const sentence of sentences) {
      if ((s + sentence).length > maxLen) break;
      s += sentence;
    }
    s = s.trim() || body.slice(0, maxLen);
  }
  return s.length > maxLen ? s.slice(0, maxLen - 1).trimEnd() + '…' : s;
}

/** Build the automatic tags for an item. Manual tags are kept by the caller. */
export function autoTags(item) {
  const tags = new Set();
  if (item.type && item.type !== 'website') tags.add(item.type);
  for (const k of keywords(item, 4)) tags.add(k);
  return [...tags].map((name) => ({ name, auto: true }));
}

/** Merge new tags into existing ones, keeping manual tags and de-duplicating by name. */
export function mergeTags(existing = [], incoming = []) {
  const byName = new Map();
  for (const t of [...existing, ...incoming]) {
    const name = String(t.name || '').trim().toLowerCase();
    if (!name) continue;
    const prev = byName.get(name);
    byName.set(name, { name, auto: prev ? prev.auto && t.auto : !!t.auto });
  }
  return [...byName.values()];
}
