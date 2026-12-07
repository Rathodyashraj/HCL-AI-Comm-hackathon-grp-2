// Turns documents into sections and chunks (pure, no database).
//   Markdown: every "## Heading" starts a section; text before the first one is "Overview".
//   PDF: every page is a section; its first line is the heading.
// Sections longer than about 400 tokens are split with a 50-token overlap, and every piece
// keeps its section heading, so a chunk always says where it came from.
import { marked } from 'marked';

const words = (text) => text.split(/\s+/).filter(Boolean);

/** Rough token count for English text (about 3 words = 4 tokens). */
export const approxTokens = (text) => Math.ceil((words(text).length * 4) / 3);
const tokensToWords = (tokens) => Math.max(1, Math.floor((tokens * 3) / 4));

/** Inline Markdown to plain text: **bold**, `code`, [links](url) and emphasis. */
export function plainText(markdown) {
  return String(markdown ?? '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[^\w*])[*_](\S(?:.*?\S)?)[*_](?![\w*])/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .trim();
}

/** Plain text of one block from the marked lexer. */
function blockText(token) {
  switch (token.type) {
    case 'paragraph':
    case 'text':
    case 'heading':
    case 'blockquote':
      return plainText(token.text);
    case 'list':
      return token.items.map((item) => `- ${plainText(item.text)}`).join('\n');
    case 'table':
      return [
        token.header.map((cell) => plainText(cell.text)).join(' | '),
        ...token.rows.map((row) => row.map((cell) => plainText(cell.text)).join(' | ')),
      ].join('\n');
    case 'code':
      return token.text;
    case 'space':
    case 'hr':
    case 'html':
      return '';
    default:
      return plainText(token.raw ?? '');
  }
}

/** Markdown body (without front matter) -> [{ section, text }]. The "# Title" line is skipped. */
export function markdownSections(markdown, { introTitle = 'Overview' } = {}) {
  const sections = [];
  let current = { section: introTitle, parts: [] };
  const flush = () => {
    const text = current.parts.filter(Boolean).join('\n').trim();
    if (text) sections.push({ section: current.section, text });
  };
  for (const token of marked.lexer(markdown)) {
    if (token.type === 'heading' && token.depth === 1) continue;
    if (token.type === 'heading' && token.depth === 2) {
      flush();
      current = { section: plainText(token.text), parts: [] };
      continue;
    }
    current.parts.push(blockText(token));
  }
  flush();
  return sections;
}

/** PDF pages [{ text }] -> [{ section, text }]: the first line of each page is its heading. */
export function pdfSections(pages) {
  return pages
    .map((page, i) => {
      const lines = String(page.text ?? '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) return null;
      if (lines.length === 1) return { section: `Page ${i + 1}`, text: lines[0] };
      return { section: lines[0], text: lines.slice(1).join('\n') };
    })
    .filter(Boolean);
}

/**
 * Splits one section into pieces of at most `maxTokens`, overlapping by about `overlapTokens`.
 * Splits between lines where possible (so table rows stay whole), else between words.
 */
export function splitSection({ section, text }, { maxTokens, overlapTokens }) {
  if (approxTokens(text) <= maxTokens) return [{ section, text }];
  const maxWords = tokensToWords(maxTokens);
  const overlapWords = Math.min(tokensToWords(overlapTokens), maxWords - 1);

  // Units to pack: whole lines, but a line longer than a piece is cut into short word runs
  // (overlap-sized) so the overlap still works inside it.
  const units = [];
  const runWords = Math.max(overlapWords, 1);
  for (const line of text.split('\n')) {
    const w = words(line);
    if (w.length <= maxWords) {
      if (w.length) units.push(w.join(' '));
      continue;
    }
    for (let i = 0; i < w.length; i += runWords) units.push(w.slice(i, i + runWords).join(' '));
  }

  const pieces = [];
  let current = [];
  let count = 0;
  for (const unit of units) {
    const n = words(unit).length;
    if (count + n > maxWords && current.length > 0) {
      pieces.push(current.join('\n'));
      // Start the next piece with the last lines of this one, about overlapWords long.
      const carry = [];
      let carried = 0;
      for (let i = current.length - 1; i >= 0 && carried < overlapWords; i--) {
        carry.unshift(current[i]);
        carried += words(current[i]).length;
      }
      current = carried + n > maxWords ? [] : carry;
      count = current.reduce((sum, u) => sum + words(u).length, 0);
    }
    current.push(unit);
    count += n;
  }
  if (current.length) pieces.push(current.join('\n'));
  return pieces.map((piece) => ({ section, text: piece }));
}

/** Sections -> numbered chunks [{ chunkNo, section, text, tokenCount }]. */
export function chunkSections(sections, { maxTokens, overlapTokens }) {
  return sections
    .flatMap((s) => splitSection(s, { maxTokens, overlapTokens }))
    .map((piece, i) => ({ chunkNo: i + 1, ...piece, tokenCount: approxTokens(piece.text) }));
}

/** The text that is embedded for a chunk: "Title > Section: text". */
export const embeddingText = (title, chunk) => `${title} > ${chunk.section}: ${chunk.text}`;
