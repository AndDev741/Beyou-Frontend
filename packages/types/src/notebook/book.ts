/**
 * The book reader: a PDF source whose file the server keeps, read in the study room.
 *
 * Page numbers here are always the PHYSICAL page of the PDF, 1-based, the same numbering the
 * server gives every chunk of the source. A highlight and a citation on "page 214" mean the same
 * page without any conversion; the printed label ("p. 196") is only ever shown, never stored.
 */

/** Mirrored by the CHECK on `notebook_book_highlights.color` (V48). */
export type HighlightColor = 'YELLOW' | 'GREEN' | 'BLUE' | 'PINK';

export const HIGHLIGHT_COLORS: readonly HighlightColor[] = ['YELLOW', 'GREEN', 'BLUE', 'PINK'];

/** A rectangle relative to the page box: every value in [0, 1], so zoom and device do not matter. */
export type NormRect = { x: number; y: number; w: number; h: number };

export type BookHighlight = {
    id: string;
    sourceId: string;
    pageNumber: number;
    rects: NormRect[];
    quote: string;
    prefix: string | null;
    suffix: string | null;
    color: HighlightColor;
    note: string | null;
    createdAt: string;
    updatedAt: string;
};

export type CreateHighlightRequest = {
    pageNumber: number;
    rects: NormRect[];
    quote: string;
    prefix?: string;
    suffix?: string;
    color: HighlightColor;
    note?: string;
};

/** `note: ""` clears the note. */
export type UpdateHighlightRequest = { color?: HighlightColor; note?: string };

export type BookSearchHit = { chunkId: string; pageNumber: number; excerpt: string };

/** `url` is API-relative (`/api/v1/notebook/book-files/...`); resolve it against the API origin. */
export type BookFileUrl = { url: string; expiresAt: string };

/** What a question about a selection carries to the chat. */
export type ChatPassageRequest = { sourceId: string; pageNumber: number; text: string };

/** The selection a question was asked about, as the chat history shows it. */
export type PassageRef = { sourceId: string; sourceTitle: string; pageNumber: number; text: string };

/** The `bookQuote` block appended through `POST /notebook/pages/{id}/append`. */
export type BookQuoteRequest = { sourceId: string; pageNumber: number; text: string; color?: HighlightColor };

/** Largest book the server keeps, mirroring the backend's MAX_BOOK_BYTES. */
export const MAX_BOOK_BYTES = 60 * 1024 * 1024;

/** Longest quote a highlight, a passage or a book quote may carry. */
export const MAX_BOOK_QUOTE_LENGTH = 4000;

/** Longest note on a highlight. */
export const MAX_HIGHLIGHT_NOTE_LENGTH = 4000;

/** BlockNote type of the quote block. Must match the server's MarkdownBlocks and both mobile schemas. */
export const BOOK_QUOTE_BLOCK = 'bookQuote';

/** Quick actions on a selection. The client words each one as the chat message, in the reader's language. */
export type BookQuickAction = 'EXPLAIN' | 'SIMPLIFY' | 'EXAMPLE' | 'TRANSLATE' | 'QUIZ';

export const BOOK_QUICK_ACTIONS: readonly BookQuickAction[] = ['EXPLAIN', 'SIMPLIFY', 'EXAMPLE', 'TRANSLATE', 'QUIZ'];
