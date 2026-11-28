import 'server-only';
import sanitizeHtml from 'sanitize-html';
import { isArticleHtml, plainTextToArticleHtml } from '@/lib/article-content-format';

const colorPattern = [
  /^#[0-9a-f]{3,8}$/i,
  /^rgba?\(\s*[\d.%]+\s*,\s*[\d.%]+\s*,\s*[\d.%]+(?:\s*,\s*[\d.%]+)?\s*\)$/i,
];

const ARTICLE_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'p', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'u', 's',
    'blockquote', 'a', 'img', 'br', 'hr', 'span', 'mark', 'figure', 'figcaption',
    'table', 'thead', 'tbody', 'tr', 'th', 'td', 'sub', 'sup',
  ],
  allowedAttributes: {
    a: ['href', 'name', 'target', 'rel', 'class'],
    img: ['src', 'alt', 'width', 'height', 'loading', 'class'],
    span: ['style', 'class'],
    p: ['style', 'class'],
    h2: ['style', 'class'],
    h3: ['style', 'class'],
    h4: ['style', 'class'],
    blockquote: ['class'],
    figure: ['class'],
    figcaption: ['class'],
    table: ['class'],
    th: ['colspan', 'rowspan'],
    td: ['colspan', 'rowspan'],
  },
  allowedStyles: {
    span: {
      color: colorPattern,
      'background-color': colorPattern,
    },
    p: { 'text-align': [/^(left|right|center|justify)$/] },
    h2: { 'text-align': [/^(left|right|center|justify)$/] },
    h3: { 'text-align': [/^(left|right|center|justify)$/] },
    h4: { 'text-align': [/^(left|right|center|justify)$/] },
  },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs: {
        ...attribs,
        rel: 'nofollow noopener noreferrer',
      },
    }),
  },
};

export function sanitizeArticleContent(content: string | null | undefined): string {
  const value = content ?? '';
  const prepared = isArticleHtml(value) ? value : plainTextToArticleHtml(value);
  return sanitizeHtml(prepared, ARTICLE_SANITIZE_OPTIONS);
}

export function extractArticlePlainText(content: string | null | undefined): string {
  const blockSeparated = sanitizeArticleContent(content).replace(/<\/(?:p|h[1-6]|li|blockquote|tr|td|th|figcaption)\s*>/gi, ' ');
  return sanitizeHtml(blockSeparated, {
    allowedTags: [],
    allowedAttributes: {},
    textFilter: (text) => text,
  })
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200e\u200f\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .trim();
}
