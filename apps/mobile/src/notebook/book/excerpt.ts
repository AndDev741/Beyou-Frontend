/**
 * The book search's excerpts. The server marks matches the way Postgres' ts_headline does, with
 * <b>…</b>; nothing else in an excerpt is markup, and none of it is ever rendered as HTML.
 */
export type ExcerptPart = { text: string; match: boolean };

export function excerptParts(excerpt: string): ExcerptPart[] {
  const parts: ExcerptPart[] = [];
  let match = false;
  for (const piece of excerpt.split(/(<\/?b>)/i)) {
    if (/^<b>$/i.test(piece)) match = true;
    else if (/^<\/b>$/i.test(piece)) match = false;
    else if (piece) parts.push({ text: piece, match });
  }
  return parts;
}

/** The excerpt as plain text, for flashing it on the page. */
export const excerptText = (excerpt: string): string => excerptParts(excerpt).map((part) => part.text).join('');
