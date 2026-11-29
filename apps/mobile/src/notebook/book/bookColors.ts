import type { HighlightColor } from '@beyou/types/notebook/book';
import { withAlpha, type Theme } from '@beyou/theme';

/**
 * The four highlight colours, the phone's copy of the web's `--book-hl-*` tokens (apps/web
 * index.css). Two sets: a translucent wash laid over the PDF page, which is white in every theme
 * so one set serves light and dark, and a solid one for the UI around the book (swatches, the
 * dots in the highlights list, the quote block's border), where a wash would vanish on a dark
 * surface. This file is the only place they are written.
 */
export const HIGHLIGHT_WASH: Record<HighlightColor, string> = {
  YELLOW: 'rgba(250,204,21,0.42)',
  GREEN: 'rgba(74,222,128,0.42)',
  BLUE: 'rgba(96,165,250,0.42)',
  PINK: 'rgba(244,114,182,0.42)',
};

export const HIGHLIGHT_SOLID: Record<HighlightColor, string> = {
  YELLOW: 'rgb(234,179,8)',
  GREEN: 'rgb(34,197,94)',
  BLUE: 'rgb(59,130,246)',
  PINK: 'rgb(236,72,153)',
};

const COLORS = new Set<string>(Object.keys(HIGHLIGHT_SOLID));

/** A stored colour, or yellow for anything the server or an old block might hold. */
export const highlightColorOf = (value: unknown): HighlightColor =>
  typeof value === 'string' && COLORS.has(value) ? (value as HighlightColor) : 'YELLOW';

/**
 * The CSS variables @beyou/book-reader reads, worked out from the app's theme. Set on the DOM
 * component's root, so the reader inside the web view follows the theme the phone shows.
 */
export function readerCssVars(theme: Theme): Record<string, string> {
  return {
    '--book-hl-yellow': HIGHLIGHT_WASH.YELLOW,
    '--book-hl-green': HIGHLIGHT_WASH.GREEN,
    '--book-hl-blue': HIGHLIGHT_WASH.BLUE,
    '--book-hl-pink': HIGHLIGHT_WASH.PINK,
    '--book-hl-note': withAlpha(theme.text, 0.75),
    '--book-flash': withAlpha(theme.accent, 0.35),
    '--book-selection': withAlpha(theme.accent, 0.28),
    '--book-reader-muted': theme.text2,
    '--book-reader-bg': theme.bg,
  };
}
