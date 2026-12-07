// Image helpers: a small thumbnail and a colour palette for colour search.

export const COLOR_NAMES = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'brown', 'black', 'gray', 'white'];

export function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

/** Map an RGB colour to one of COLOR_NAMES. */
export function colorName(r, g, b) {
  const [h, s, l] = rgbToHsl(r, g, b);
  if (l < 0.12) return 'black';
  if (l > 0.92) return 'white';
  if (s < 0.15) return 'gray';
  if (h >= 15 && h < 45 && l < 0.45) return 'brown';
  if (h < 15 || h >= 345) return l > 0.75 ? 'pink' : 'red';
  if (h < 45) return 'orange';
  if (h < 70) return 'yellow';
  if (h < 160) return 'green';
  if (h < 195) return 'teal';
  if (h < 255) return 'blue';
  if (h < 290) return 'purple';
  return 'pink';
}

const hex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

/** Dominant colours of RGBA pixel data, most common first. */
export function palette(data, max = 4) {
  const buckets = new Map();
  for (let i = 0; i < data.length; i += 16) { // every 4th pixel
    if (data[i + 3] < 128) continue;
    const key = (data[i] >> 4) << 8 | (data[i + 1] >> 4) << 4 | (data[i + 2] >> 4);
    const b = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
    b.n++; b.r += data[i]; b.g += data[i + 1]; b.b += data[i + 2];
    buckets.set(key, b);
  }
  const total = [...buckets.values()].reduce((n, b) => n + b.n, 0) || 1;
  const out = [];
  const seen = new Set();
  for (const b of [...buckets.values()].sort((x, y) => y.n - x.n)) {
    const r = Math.round(b.r / b.n), g = Math.round(b.g / b.n), bl = Math.round(b.b / b.n);
    const name = colorName(r, g, bl);
    if (seen.has(name)) continue;
    if (b.n / total < 0.04 && out.length) break;
    seen.add(name);
    out.push({ hex: hex(r, g, bl), name });
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Fetch or decode an image, return { thumb: Blob, colors, width, height }.
 * Works in the service worker (OffscreenCanvas) and in pages.
 */
export async function processImage(source, maxSize = 640) {
  const blob = source instanceof Blob ? source : await (await fetch(source)).blob();
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, w, h);
  const colors = palette(ctx.getImageData(0, 0, w, h).data);
  const thumb = await canvas.convertToBlob({ type: 'image/webp', quality: 0.82 });
  bitmap.close?.();
  return { thumb, colors, width: bitmap.width, height: bitmap.height };
}
