import type { HighlightColor, NormRect } from '@beyou/types/notebook/book';

export type { HighlightColor, NormRect };

/** A box in the coordinates of the window (or web view) the reader runs in, CSS pixels. */
export type ViewportRect = { x: number; y: number; width: number; height: number };

/** One entry of the PDF's table of contents. `page` is the 1-based physical page, null when the link goes nowhere. */
export type OutlineItem = { title: string; page: number | null; children: OutlineItem[] };

/** The outline as one list, for a rail that indents by depth. */
export type FlatOutlineItem = { title: string; page: number | null; depth: number };

export type ReaderHighlight = {
    id: string;
    pageNumber: number;
    rects: NormRect[];
    color: HighlightColor;
    hasNote: boolean;
};

/**
 * What the person selected, ready to store as a highlight or to send as a passage: rects relative to
 * the page box (one per line), the quote with up to ~100 characters of text before and after it, and
 * where the selection sits on screen so the host can float a toolbar next to it.
 */
export type ReaderSelection = {
    pageNumber: number;
    rects: NormRect[];
    quote: string;
    prefix: string;
    suffix: string;
    anchor: ViewportRect;
};

/** Change `nonce` to navigate again to the same page. */
export type ReaderGoTo = { page: number; flashText?: string; nonce: number };

/** `number` is the pdf.js viewport scale: 1 renders a PDF point as one CSS pixel. */
export type ReaderZoom = 'fit-width' | number;

export type ReaderErrorCode = 'LOAD_FAILED' | 'NO_TEXT';

export type DocumentInfo = { pageCount: number; outline: OutlineItem[]; pageLabels: string[] | null };

/** Words the reader shows on its own. Hosts translate them; English defaults keep the package usable bare. */
export type ReaderLabels = {
    loading?: string;
    /** Accessible name of a page, e.g. "Page 3". */
    page?: (page: number) => string;
};

/** What a host can do to the reader through a ref, for hosts where a prop change is awkward. */
export type BookReaderHandle = {
    clearSelection(): void;
    goTo(page: number, flashText?: string): void;
};

export type BookReaderProps = {
    /** Absolute URL of the PDF. A signed, Range-capable URL, or a blob: URL of cached bytes. */
    fileUrl: string;
    initialPage?: number;
    highlights: ReaderHighlight[];
    goTo?: ReaderGoTo;
    zoom?: ReaderZoom;
    /** URL of `pdf.worker(.min).mjs`. Without it pdf.js runs in the page's own thread (the "fake worker"). */
    workerSrc?: string;
    /**
     * Largest canvas, in pixels, a page renders into. Default 16 777 216 (4096²), or 4 194 304
     * (2048²) when the reader is in low-memory mode.
     */
    maxCanvasPixels?: number;
    /**
     * Keep only the visible pages and one on each side rendered, and smaller canvases. On by
     * itself when the reader is narrower than 640 px (a phone); pass true or false to decide.
     */
    lowMemory?: boolean;
    /**
     * Read the PDF only in ranges: no full download running behind the pages. Less data on a
     * phone; the whole file never arrives, so `onFileLoaded` does not fire.
     */
    rangeOnly?: boolean;
    /** Change it to clear the selection (a host's own toolbar acted on it). */
    clearSelectionNonce?: number;
    labels?: ReaderLabels;
    onDocumentLoaded?(info: DocumentInfo): void;
    /** The page most visible. Called on every change; debounce on the host side. */
    onPageChange?(page: number): void;
    onSelection?(selection: ReaderSelection | null): void;
    onHighlightPress?(id: string, anchor: ViewportRect): void;
    onError?(code: ReaderErrorCode): void;
    /** The scale "fit-width" (or the number given) resolves to, so a host can step zoom from it. */
    onScaleChange?(scale: number): void;
    /** Bytes received out of the total, while the file streams in. */
    onLoadProgress?(loaded: number, total: number): void;
    /** The whole file arrived. Hosts that cache books keep these bytes. */
    onFileLoaded?(data: Uint8Array): void;
};
