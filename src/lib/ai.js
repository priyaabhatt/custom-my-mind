// Optional on-device AI using Chrome's built-in models (Summarizer and Prompt APIs).
// Nothing leaves the computer. When the APIs are missing, callers fall back to the rule-based tagger.

export async function aiStatus() {
  const out = { summarizer: 'unavailable', prompt: 'unavailable' };
  try { if ('Summarizer' in self) out.summarizer = await self.Summarizer.availability(); } catch { /* ignore */ }
  try { if ('LanguageModel' in self) out.prompt = await self.LanguageModel.availability(); } catch { /* ignore */ }
  return out;
}

export const aiAvailable = (s) => s.summarizer !== 'unavailable' || s.prompt !== 'unavailable';

function sourceText(item) {
  return [item.title, item.description, item.text, item.note].filter(Boolean).join('\n\n').slice(0, 12000);
}

export async function aiSummarize(item, onProgress) {
  if (!('Summarizer' in self)) throw new Error('On-device summaries are not available in this browser.');
  const summarizer = await self.Summarizer.create({
    type: 'tldr',
    length: 'short',
    format: 'plain-text',
    monitor(m) { m.addEventListener('downloadprogress', (e) => onProgress?.(e.loaded)); },
  });
  try {
    return (await summarizer.summarize(sourceText(item))).trim();
  } finally {
    summarizer.destroy?.();
  }
}

export async function aiTags(item, onProgress) {
  if (!('LanguageModel' in self)) throw new Error('On-device tagging is not available in this browser.');
  const session = await self.LanguageModel.create({
    monitor(m) { m.addEventListener('downloadprogress', (e) => onProgress?.(e.loaded)); },
  });
  try {
    const answer = await session.prompt(
      `Give 3 to 6 short lowercase topic tags (one or two words each) for this saved item. ` +
      `Reply with a JSON array of strings only.\n\n${sourceText(item).slice(0, 6000)}`,
      { responseConstraint: { type: 'array', items: { type: 'string' }, maxItems: 6 } },
    );
    const tags = JSON.parse(answer.match(/\[[\s\S]*\]/)?.[0] || '[]');
    return tags.map((t) => String(t).toLowerCase().trim()).filter((t) => t && t.length <= 30).slice(0, 6);
  } finally {
    session.destroy?.();
  }
}
