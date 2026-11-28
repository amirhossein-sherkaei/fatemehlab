const HTML_BLOCK_TAG = /<\/?(?:p|h[1-6]|ul|ol|li|blockquote|strong|b|em|i|u|s|a|img|br|hr|figure|figcaption|table|thead|tbody|tr|td|th|span|div)\b[^>]*>/i;

export function escapeArticleHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isArticleHtml(value: string): boolean {
  return HTML_BLOCK_TAG.test(value);
}

function getListMarker(line: string): { kind: 'ordered' | 'unordered'; text: string } | null {
  const trimmed = line.trim();
  const ordered = trimmed.match(/^(?:[0-9۰-۹٠-٩]{1,2}\s*[.)،-]|[۰-۹٠-٩]{1,2}\s*[:：])\s*(.+)$/u);
  if (ordered) return { kind: 'ordered', text: ordered[1].trim() };
  const unordered = trimmed.match(/^[-*•●▪]\s*(.+)$/u);
  if (unordered) return { kind: 'unordered', text: unordered[1].trim() };
  return null;
}

function shouldBeHeading(text: string): boolean {
  const value = text.trim().replace(/[:：]$/, '').trim();
  if (!value || value.length > 64) return false;
  return /^(مقدمه|جمع‌بندی|جمع بندی|نتیجه‌گیری|نتیجه گیری|سؤالات متداول|سوالات متداول|نکات مهم|روش استفاده|نحوه استفاده|هشدارها|پرسش‌های متداول|پرسش های متداول)$/u.test(value);
}

function splitLongParagraph(text: string): string[] {
  const sentences = text.match(/[^.!؟?]+[.!؟?]?/gu)?.map((part) => part.trim()).filter(Boolean) ?? [text];
  if (sentences.length < 5) return [text];
  const result: string[] = [];
  for (let index = 0; index < sentences.length; index += 3) {
    result.push(sentences.slice(index, index + 3).join(' ').trim());
  }
  return result.filter(Boolean);
}

/** Converts legacy plain-text article bodies into semantic HTML without changing their wording. */
export function plainTextToArticleHtml(input: string): string {
  const source = input.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim();
  if (!source) return '<p></p>';
  if (isArticleHtml(source)) return source;

  const lines = source.split('\n');
  const output: string[] = [];
  let index = 0;

  while (index < lines.length) {
    while (index < lines.length && !lines[index].trim()) index++;
    if (index >= lines.length) break;

    const firstMarker = getListMarker(lines[index]);
    if (firstMarker) {
      const kind = firstMarker.kind;
      const items: string[] = [];
      while (index < lines.length) {
        if (!lines[index].trim()) {
          let nextNonEmpty = index + 1;
          while (nextNonEmpty < lines.length && !lines[nextNonEmpty].trim()) nextNonEmpty++;
          const nextMarker = nextNonEmpty < lines.length ? getListMarker(lines[nextNonEmpty]) : null;
          if (nextMarker?.kind === kind) {
            index = nextNonEmpty;
            continue;
          }
          break;
        }
        const marker = getListMarker(lines[index]);
        if (!marker || marker.kind !== kind) break;
        items.push(marker.text);
        index++;
      }
      if (items.length) {
        const tag = kind === 'ordered' ? 'ol' : 'ul';
        output.push(`<${tag}>${items.map((item) => `<li>${escapeArticleHtml(item)}</li>`).join('')}</${tag}>`);
      }
      continue;
    }

    const paragraphLines: string[] = [];
    while (index < lines.length && lines[index].trim()) {
      if (getListMarker(lines[index])) break;
      paragraphLines.push(lines[index].trim());
      index++;
    }
    const block = paragraphLines.join(' ').replace(/\s+/g, ' ').trim();
    if (!block) continue;

    if (shouldBeHeading(block)) {
      output.push(`<h2>${escapeArticleHtml(block)}</h2>`);
      continue;
    }

    const labelMatch = block.match(/^([^:：]{2,32})[:：]\s+(.+)$/u);
    if (labelMatch && !/[.!؟?]/u.test(labelMatch[1])) {
      const colon = block.includes('：') ? '：' : ':';
      output.push(`<p><strong>${escapeArticleHtml(labelMatch[1])}${colon}</strong> ${escapeArticleHtml(labelMatch[2])}</p>`);
      continue;
    }

    for (const paragraph of splitLongParagraph(block)) {
      output.push(`<p>${escapeArticleHtml(paragraph)}</p>`);
    }
  }

  return output.join('\n');
}

/** Tiptap's initial content must be HTML; legacy database rows may still be plain text. */
export function prepareArticleContentForEditor(content: string | null | undefined): string {
  const value = content ?? '';
  return isArticleHtml(value) ? value : plainTextToArticleHtml(value);
}
