'use dom';

// pdf.js runs its parser in this web view's own thread (the "fake worker"): Metro cannot emit a
// worker file, and Android's web view refuses a module worker built from a blob on a file:// page
// (the 2026-11-29 spike). The worker module is bundled here and published on
// `globalThis.pdfjsWorker` before @beyou/book-reader loads pdf.js, which then skips its own
// worker setup. Imported first on purpose.
import * as pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { useMemo, useRef, type CSSProperties, type Ref } from 'react';
import { useDOMImperativeHandle, type DOMProps } from 'expo/dom';
import {
  BookReader,
  type BookReaderHandle as CoreHandle,
  type DocumentInfo,
  type ReaderErrorCode,
  type ReaderGoTo,
  type ReaderHighlight,
  type ReaderSelection,
  type ViewportRect,
} from '@beyou/book-reader';
import type { BookReaderHandle, BookReaderStrings } from './bookBridge';

(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = pdfjsWorker;

type Props = {
  fileUrl: string;
  /** Read once per file: later jumps come through `goTo`. */
  initialPage: number;
  highlights: ReaderHighlight[];
  goTo?: ReaderGoTo;
  strings: BookReaderStrings;
  /** The theme's colours as the CSS variables the reader reads (bookColors.readerCssVars). */
  cssVars: Record<string, string>;
  onDocumentLoaded: (info: DocumentInfo) => Promise<void>;
  onPageChange: (page: number) => Promise<void>;
  onSelection: (selection: ReaderSelection | null) => Promise<void>;
  onHighlightPress: (id: string, anchor: ViewportRect) => Promise<void>;
  onError: (code: ReaderErrorCode) => Promise<void>;
  ref?: Ref<BookReaderHandle>;
  dom?: DOMProps;
};

// The DOM shell gives the body its default margin and a flex #root; the reader wants the whole view.
const RESET = 'html,body{margin:0;padding:0;height:100%;overflow:hidden;background:var(--book-reader-bg,transparent);-webkit-tap-highlight-color:transparent}';

/**
 * The book inside a web view: @beyou/book-reader filling the screen, nothing else. The native
 * screen (app/notebook-book.tsx) owns everything around it, the bars, sheets and the network
 * calls, and talks to the reader through these props and the handle.
 */
export default function BookReaderDom(props: Props) {
  const { fileUrl, initialPage, highlights, goTo, strings, cssVars, ref } = props;
  // The callbacks are proxies to the native side and change identity on every render there.
  const callbacks = useRef(props);
  callbacks.current = props;
  const core = useRef<CoreHandle>(null);

  useDOMImperativeHandle(
    ref as Ref<BookReaderHandle>,
    () => ({
      clearSelection: () => core.current?.clearSelection(),
    }),
    [],
  );

  const labels = useMemo(
    () => ({
      loading: strings.loading,
      page: (n: number) => strings.pageAria.replace('{{page}}', String(n)),
    }),
    [strings],
  );

  return (
    <div style={{ position: 'fixed', inset: 0, ...(cssVars as CSSProperties) }} data-testid="book-reader-dom">
      <style>{RESET}</style>
      {/* A phone: ranges only (no full download behind the pages) and the reader's low-memory
          mode, which it picks by itself on a screen this narrow. */}
      <BookReader
        ref={core}
        fileUrl={fileUrl}
        initialPage={initialPage}
        highlights={highlights}
        goTo={goTo}
        zoom="fit-width"
        rangeOnly
        labels={labels}
        onDocumentLoaded={(info) => void callbacks.current.onDocumentLoaded(info)}
        onPageChange={(page) => void callbacks.current.onPageChange(page)}
        onSelection={(selection) => void callbacks.current.onSelection(selection)}
        onHighlightPress={(id, anchor) => void callbacks.current.onHighlightPress(id, anchor)}
        onError={(code) => void callbacks.current.onError(code)}
      />
    </div>
  );
}
