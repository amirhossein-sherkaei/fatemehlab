import sanitizeHtml from 'sanitize-html';

type ProductRichTextProps = {
  content: string;
  className?: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineMarkdown(value: string): string {
  let html = escapeHtml(value);
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/__(.+?)__/g, '<strong>$1</strong>');
  html = html.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');
  html = html.replace(/(?<!_)_([^_\n]+)_(?!_)/g, '<em>$1</em>');
  html = html.replace(/~~(.+?)~~/g, '<del>$1</del>');
  return html;
}

function markdownToHtml(value: string): string {
  const lines = value.replace(/\r\n?/g, '\n').split('\n');
  const output: string[] = [];
  let paragraph: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let listItems: string[] = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    output.push(`<p>${paragraph.map(renderInlineMarkdown).join('<br>')}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (!listType || !listItems.length) {
      listType = null;
      listItems = [];
      return;
    }
    output.push(`<${listType}>${listItems.map((item) => `<li>${renderInlineMarkdown(item)}</li>`).join('')}</${listType}>`);
    listType = null;
    listItems = [];
  };
  const flushAll = () => {
    flushParagraph();
    flushList();
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushAll();
      continue;
    }

    const heading = line.match(/^#{1,4}\s+(.+)$/);
    if (heading) {
      flushAll();
      output.push(`<h3>${renderInlineMarkdown(heading[1])}</h3>`);
      continue;
    }

    const quote = line.match(/^>\s?(.+)$/);
    if (quote) {
      flushAll();
      output.push(`<blockquote><p>${renderInlineMarkdown(quote[1])}</p></blockquote>`);
      continue;
    }

    if (/^(?:---+|___+|\*\*\*+)$/.test(line)) {
      flushAll();
      output.push('<hr>');
      continue;
    }

    const unordered = line.match(/^[-*+•]\s+(.+)$/);
    const ordered = line.match(/^(?:\d+|[۰-۹٠-٩]+)[.)]\s+(.+)$/);
    if (unordered || ordered) {
      flushParagraph();
      const nextType = unordered ? 'ul' : 'ol';
      if (listType && listType !== nextType) flushList();
      listType = nextType;
      listItems.push((unordered || ordered)![1]);
      continue;
    }

    flushList();
    paragraph.push(line);
  }

  flushAll();
  return output.join('');
}

const ALLOWED_TAGS = [
  'p', 'br', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 'del',
  'ul', 'ol', 'li', 'blockquote', 'hr', 'code', 'a',
];

function toSafeProductHtml(content: string): string {
  const trimmed = content.trim();
  if (!trimmed) return '';

  const containsSafeRichHtml = /<\/?(?:p|h[1-4]|ul|ol|li|strong|b|em|i|u|blockquote|br|a|div)\b/i.test(trimmed);
  const source = containsSafeRichHtml ? trimmed : markdownToHtml(trimmed);

  return sanitizeHtml(source, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: { a: ['href', 'target', 'rel'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', {
        rel: 'nofollow noopener noreferrer',
        target: '_blank',
      }),
    },
  });
}

export default function ProductRichText({ content, className = '' }: ProductRichTextProps) {
  const html = toSafeProductHtml(content);
  if (!html) return null;

  return (
    <div
      className={`fbl-product-richtext ${className}`.trim()}
      dir="rtl"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
