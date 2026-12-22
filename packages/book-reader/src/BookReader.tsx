import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createEmptyImageProbe, type EmptyImageProbe } from './emptyImages';
import { mergeLineRects, normalizeClientRects, pointInRects, toViewportRects, unionRect } from './geometry';
import {
    clampScale, computeLayout, fitWidthScale, mostVisiblePage, PAGE_GAP, PAGE_PAD, pagesInBand,
    type Layout, type PageSize,
} from './layout';
import { resolveOutline, type RawOutlineNode } from './outline';
import { PageView, type PageHandle } from './PageView';
import { loadPdfjs, resolveDestination, type PdfjsLib } from './pdfjs';
import { SelectionFix } from './selectionFix';
import { ensureStyles } from './styles';
import { clientRectsForOffsets, contextAround, offsetOfPoint } from './text';
import type { BookReaderHandle, BookReaderProps, ReaderGoTo, ReaderHighlight, ReaderSelection } from './types';

const DEFAULT_MAX_CANVAS_PIXELS = 4096 * 4096;
const LOW_MEMORY_CANVAS_PIXELS = 2048 * 2048;
/** Below this reader width the reader behaves as on a phone (see `lowMemory`). */
const SMALL_SCREEN = 640;
/** Range size when reading in ranges only: fewer requests than pdf.js's 64 KB for a big book. */
const RANGE_CHUNK = 256 * 1024;
/** Pages kept rendered above and below the viewport, in viewport heights. */
const BAND_ABOVE = 1;
const BAND_BELOW = 2;
const MAX_RENDERED_PAGES = 20;
/** Pages read without a single character of text before the reader says the PDF has no text layer. */
const NO_TEXT_AFTER = 6;
const EMPTY: ReaderHighlight[] = [];

const sameHighlight = (a: ReaderHighlight, b: ReaderHighlight) =>
    a.id === b.id && a.color === b.color && a.hasNote === b.hasNote
    && (a.rects === b.rects || JSON.stringify(a.rects) === JSON.stringify(b.rects));

const elementOf = (node: Node | null): Element | null =>
    !node ? null : node.nodeType === 1 ? (node as Element) : node.parentElement;

/**
 * A PDF reader on pdf.js's core API: a scrolling column of pages where only the pages near the
 * viewport exist, a selectable text layer per page, highlights drawn from page-relative rects and a
 * selection reported as page-relative rects plus the quote and its context.
 *
 * It knows nothing about the app: no router, store or translations. Data and words come in as props,
 * and everything the person does goes out through callbacks.
 */
export const BookReader = forwardRef<BookReaderHandle, BookReaderProps>(function BookReader(props, ref) {
    const { fileUrl, workerSrc, zoom = 'fit-width', highlights, labels, rangeOnly = false } = props;

    const rootRef = useRef<HTMLDivElement>(null);
    const cb = useRef(props);
    cb.current = props;

    const [lib, setLib] = useState<PdfjsLib | null>(null);
    const [emptyImages, setEmptyImages] = useState<EmptyImageProbe | null>(null);
    const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
    const [sizes, setSizes] = useState<PageSize[]>([]);
    const [loading, setLoading] = useState(true);
    const [box, setBox] = useState({ width: 0, height: 0 });
    const [fitBasis, setFitBasis] = useState(0);
    const [scrollTop, setScrollTop] = useState(0);
    const [selectionFix] = useState(() => (typeof document !== 'undefined' ? new SelectionFix(document) : null));

    const handles = useRef(new Map<number, PageHandle>());
    const positioned = useRef(false);
    const pendingGoTo = useRef<ReaderGoTo | null>(null);
    const handledNonce = useRef<number | null>(null);
    const pendingFlash = useRef<{ page: number; text: string } | null>(null);
    const textCheck = useRef({ pages: new Set<number>(), anyText: false, reported: false });
    const lastPage = useRef(0);
    const lastSelection = useRef<string | null>(null);
    const pointerDown = useRef(false);

    useLayoutEffect(() => {
        if (rootRef.current) ensureStyles(rootRef.current.ownerDocument);
    }, []);

    useEffect(() => () => selectionFix?.dispose(), [selectionFix]);

    // --- The document --------------------------------------------------------------------------
    useEffect(() => {
        let alive = true;
        let task: PDFDocumentLoadingTask | null = null;
        let probe: EmptyImageProbe | null = null;
        setDoc(null);
        setSizes([]);
        setLoading(true);
        positioned.current = false;
        handles.current.clear();
        textCheck.current = { pages: new Set(), anyText: false, reported: false };
        lastPage.current = 0;

        loadPdfjs(workerSrc).then(async (pdfjs) => {
            if (!alive) return;
            const source = rangeOnly
                // pdf.js aborts its first request once the headers show Range support, then reads
                // only the ranges pages need.
                ? { url: fileUrl, disableWorkerRendering: true, disableStream: true, disableAutoFetch: true, rangeChunkSize: RANGE_CHUNK }
                : { url: fileUrl, disableWorkerRendering: true };
            task = pdfjs.getDocument(source);
            probe = createEmptyImageProbe(() => pdfjs.getDocument({ ...source, isOffscreenCanvasSupported: false }));
            const documentProbe = probe;
            task.onProgress = ({ loaded, total }: { loaded: number; total: number }) => {
                if (alive) cb.current.onLoadProgress?.(loaded, total);
            };
            const pdf = await task.promise;
            const first = await pdf.getPage(1);
            if (!alive) return;
            const vp = first.getViewport({ scale: 1 });
            setLib(pdfjs);
            setEmptyImages(documentProbe);
            setSizes(Array.from({ length: pdf.numPages }, () => ({ w: vp.width, h: vp.height })));
            setDoc(pdf);
            setLoading(false);

            Promise.all([
                pdf.getOutline().catch(() => null),
                pdf.getPageLabels().catch(() => null),
            ]).then(async ([raw, pageLabels]) => {
                const outline = await resolveOutline(raw as RawOutlineNode[] | null, (dest) => resolveDestination(pdf, dest));
                if (!alive) return;
                cb.current.onDocumentLoaded?.({
                    pageCount: pdf.numPages,
                    outline,
                    pageLabels: pageLabels && pageLabels.length === pdf.numPages ? pageLabels : null,
                });
            }).catch(() => {
                if (alive) cb.current.onDocumentLoaded?.({ pageCount: pdf.numPages, outline: [], pageLabels: null });
            });

            // Resolves once every byte arrived (pdf.js streams the rest while pages render).
            pdf.getDownloadInfo()
                .then(() => (alive && cb.current.onFileLoaded ? pdf.getData() : null))
                .then((data) => {
                    if (alive && data) cb.current.onFileLoaded?.(data);
                })
                .catch(() => { /* destroyed before the end */ });
        }).catch(() => {
            if (!alive) return;
            setLoading(false);
            cb.current.onError?.('LOAD_FAILED');
        });

        return () => {
            alive = false;
            void task?.destroy();
            probe?.destroy();
        };
    }, [fileUrl, workerSrc, rangeOnly]);

    // --- Size of the scroll area ----------------------------------------------------------------
    useLayoutEffect(() => {
        const root = rootRef.current;
        if (!root) return undefined;
        const measure = () => setBox({ width: root.clientWidth, height: root.clientHeight });
        measure();
        setFitBasis(root.clientWidth);
        if (typeof ResizeObserver === 'undefined') return undefined;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const observer = new ResizeObserver(() => {
            measure();
            // Fit-width follows the width after the drag settles, not on every pixel of it.
            clearTimeout(timer);
            timer = setTimeout(() => setFitBasis(root.clientWidth), 150);
        });
        observer.observe(root);
        return () => {
            observer.disconnect();
            clearTimeout(timer);
        };
    }, []);

    const scale = zoom === 'fit-width'
        ? (sizes.length ? fitWidthScale(fitBasis, sizes[0].w) : 1)
        : clampScale(zoom);
    const lowMemory = props.lowMemory ?? (box.width > 0 && box.width < SMALL_SCREEN);
    const maxCanvasPixels = props.maxCanvasPixels ?? (lowMemory ? LOW_MEMORY_CANVAS_PIXELS : DEFAULT_MAX_CANVAS_PIXELS);

    useEffect(() => {
        if (doc) cb.current.onScaleChange?.(scale);
    }, [scale, doc]);

    const layout = useMemo(() => computeLayout(sizes, scale), [sizes, scale]);
    const layoutRef = useRef<Layout>(layout);
    const prevLayout = useRef<Layout | null>(null);

    // Zoom or a page that turned out bigger than page 1: keep the same spot of the same page in view.
    useLayoutEffect(() => {
        const prev = prevLayout.current;
        prevLayout.current = layout;
        layoutRef.current = layout;
        const root = rootRef.current;
        if (!root || !prev || !positioned.current || prev.tops.length !== layout.tops.length || prev === layout) return;
        const st = root.scrollTop;
        const [p] = pagesInBand(prev, st, st);
        const i = p - 1;
        const fraction = (st - prev.tops[i]) / Math.max(1, prev.heights[i] + PAGE_GAP);
        const next = layout.tops[i] + fraction * (layout.heights[i] + PAGE_GAP);
        if (Math.abs(next - st) > 0.5) root.scrollTop = next;
        if (prev.maxWidth > 0 && layout.maxWidth !== prev.maxWidth) {
            const center = root.scrollLeft + root.clientWidth / 2;
            root.scrollLeft = center * (layout.maxWidth / prev.maxWidth) - root.clientWidth / 2;
        }
        setScrollTop(root.scrollTop);
    }, [layout]);

    // --- Navigation -----------------------------------------------------------------------------
    const tryFlash = useCallback(() => {
        const pending = pendingFlash.current;
        if (!pending) return;
        const handle = handles.current.get(pending.page);
        if (!handle || !handle.index()) return;
        pendingFlash.current = null;
        const rects = handle.flash(pending.text);
        const root = rootRef.current;
        const l = layoutRef.current;
        if (!root || !rects?.length) return;
        // Bring the passage into view when it sits below the fold of its page.
        const i = pending.page - 1;
        const y = l.tops[i] + rects[0].y * l.heights[i];
        if (y < root.scrollTop + 24 || y > root.scrollTop + root.clientHeight - 80) {
            root.scrollTop = Math.max(0, y - root.clientHeight * 0.3);
        }
    }, []);

    const navigate = useCallback((page: number, flashText?: string) => {
        const root = rootRef.current;
        const l = layoutRef.current;
        if (!root || l.tops.length === 0) return;
        const p = Math.min(l.tops.length, Math.max(1, Math.round(page)));
        root.scrollTop = Math.max(0, l.tops[p - 1] - PAGE_GAP / 2);
        setScrollTop(root.scrollTop);
        const text = flashText?.trim();
        pendingFlash.current = text ? { page: p, text } : null;
        tryFlash();
    }, [tryFlash]);

    // First position: the pending goTo if one came before the file, else the initial page.
    useLayoutEffect(() => {
        if (!doc || positioned.current || layout.tops.length === 0 || box.height === 0) return;
        positioned.current = true;
        const pending = pendingGoTo.current;
        pendingGoTo.current = null;
        if (pending) navigate(pending.page, pending.flashText);
        else if (props.initialPage && props.initialPage > 1) navigate(props.initialPage);
        // initialPage is read once per document on purpose: later changes are the host's goTo.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [doc, layout, box.height, navigate]);

    const goTo = props.goTo;
    useEffect(() => {
        if (!goTo || goTo.nonce === handledNonce.current) return;
        handledNonce.current = goTo.nonce;
        if (!positioned.current) {
            pendingGoTo.current = goTo;
            return;
        }
        navigate(goTo.page, goTo.flashText);
    }, [goTo, navigate]);

    // --- Scrolling, the current page and the rendered window ----------------------------------
    const frame = useRef<number | null>(null);
    const onScroll = useCallback(() => {
        if (frame.current != null) return;
        frame.current = requestAnimationFrame(() => {
            frame.current = null;
            const root = rootRef.current;
            if (!root) return;
            setScrollTop(root.scrollTop);
            if (lastSelection.current) emitSelection();
        });
        // emitSelection is stable through refs.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => () => {
        if (frame.current != null) cancelAnimationFrame(frame.current);
    }, []);

    const currentPage = doc ? mostVisiblePage(layout, scrollTop, box.height) : 0;
    useEffect(() => {
        const root = rootRef.current;
        if (!doc || !root || !positioned.current || currentPage === 0) return;
        // Read the live scroll position: right after the first jump the render value is one frame old.
        const page = mostVisiblePage(layoutRef.current, root.scrollTop, root.clientHeight);
        if (page === lastPage.current) return;
        lastPage.current = page;
        cb.current.onPageChange?.(page);
    }, [currentPage, doc]);

    // Rendered: a band of viewports around the visible pages, or on a phone just the visible
    // pages and one on each side, since every canvas costs memory the web view does not have.
    let renderFrom = 1;
    let renderTo = 0;
    if (doc && layout.tops.length) {
        if (lowMemory) {
            const [first, last] = pagesInBand(layout, scrollTop, scrollTop + Math.max(1, box.height));
            renderFrom = Math.max(1, first - 1);
            renderTo = Math.min(layout.tops.length, last + 1);
        } else {
            const [first, last] = pagesInBand(layout, scrollTop - box.height * BAND_ABOVE, scrollTop + box.height * (1 + BAND_BELOW));
            renderFrom = Math.max(first, currentPage - MAX_RENDERED_PAGES / 2);
            renderTo = Math.min(last, renderFrom + MAX_RENDERED_PAGES - 1);
        }
    }

    // --- Highlights per page, stable arrays so pages that did not change skip rendering ---------
    const groups = useRef(new Map<number, ReaderHighlight[]>());
    const byPage = useMemo(() => {
        const next = new Map<number, ReaderHighlight[]>();
        for (const h of highlights) {
            const list = next.get(h.pageNumber);
            if (list) list.push(h);
            else next.set(h.pageNumber, [h]);
        }
        for (const [p, list] of next) {
            const old = groups.current.get(p);
            if (old && old.length === list.length && old.every((h, i) => sameHighlight(h, list[i]))) next.set(p, old);
        }
        groups.current = next;
        return next;
    }, [highlights]);
    const byPageRef = useRef(byPage);
    byPageRef.current = byPage;

    // --- Pages reporting in --------------------------------------------------------------------
    const onSize = useCallback((pageNumber: number, size: PageSize) => {
        setSizes((prev) => {
            const old = prev[pageNumber - 1];
            if (!old || (Math.abs(old.w - size.w) < 0.5 && Math.abs(old.h - size.h) < 0.5)) return prev;
            const next = prev.slice();
            next[pageNumber - 1] = size;
            return next;
        });
    }, []);

    const onTextReady = useCallback((handle: PageHandle, itemCount: number) => {
        handles.current.set(handle.pageNumber, handle);
        const check = textCheck.current;
        if (itemCount > 0) check.anyText = true;
        check.pages.add(handle.pageNumber);
        const total = layoutRef.current.tops.length;
        if (!check.anyText && !check.reported && check.pages.size >= Math.min(NO_TEXT_AFTER, total)) {
            check.reported = true;
            cb.current.onError?.('NO_TEXT');
        }
        if (pendingFlash.current?.page === handle.pageNumber) tryFlash();
    }, [tryFlash]);

    const onGone = useCallback((pageNumber: number) => {
        handles.current.delete(pageNumber);
    }, []);

    // --- Selection -----------------------------------------------------------------------------
    const computeSelection = (): ReaderSelection | null => {
        const root = rootRef.current;
        const sel = root?.ownerDocument.getSelection();
        if (!root || !sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
        const range = sel.getRangeAt(0);
        let pageEl = elementOf(range.startContainer)?.closest<HTMLElement>('[data-page-number]') ?? null;
        let fromStart = false;
        if (!pageEl || !root.contains(pageEl)) {
            // Started in the gap above a page: take the first page the selection touches.
            pageEl = null;
            for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-page-number]'))) {
                if (range.intersectsNode(el)) {
                    pageEl = el;
                    fromStart = true;
                    break;
                }
            }
        }
        if (!pageEl) return null;
        const pageNumber = Number(pageEl.dataset.pageNumber);
        const handle = handles.current.get(pageNumber);
        const index = handle?.index();
        const layer = handle?.textLayer();
        if (!index || !layer) return null;
        const start = fromStart ? 0 : offsetOfPoint(index, range.startContainer, range.startOffset);
        // A selection running onto the next page stops at the end of this one.
        const end = layer.contains(range.endContainer)
            ? offsetOfPoint(index, range.endContainer, range.endOffset)
            : index.text.length;
        if (end <= start) return null;
        const { quote, prefix, suffix } = contextAround(index.text, start, end);
        if (!quote) return null;
        const pageBox = pageEl.getBoundingClientRect();
        const rects = mergeLineRects(normalizeClientRects(clientRectsForOffsets(index, start, end), pageBox));
        if (rects.length === 0) return null;
        return { pageNumber, rects, quote, prefix, suffix, anchor: unionRect(toViewportRects(rects, pageBox)) };
    };
    const computeRef = useRef(computeSelection);
    computeRef.current = computeSelection;

    const emitSelection = useCallback(() => {
        const selection = computeRef.current();
        const key = selection
            ? `${selection.pageNumber}|${selection.quote.length}|${selection.prefix}|${Math.round(selection.anchor.x)}|${Math.round(selection.anchor.y)}`
            : null;
        if (key === lastSelection.current) return;
        lastSelection.current = key;
        cb.current.onSelection?.(selection);
    }, []);

    useEffect(() => {
        const root = rootRef.current;
        if (!root) return undefined;
        const d = root.ownerDocument;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const onSelectionChange = () => {
            clearTimeout(timer);
            // A mouse drag reports once, on release. Touch handles have no pointerup, so they settle on a pause.
            if (pointerDown.current) return;
            timer = setTimeout(emitSelection, 180);
        };
        const onPointerDown = (e: PointerEvent) => {
            const target = e.target as Element | null;
            if (!target || !root.contains(target)) return;
            // Only text runs are selectable, so a press in a gap or a margin would leave the old
            // selection (and the host's toolbar) standing. It clears it, as a click elsewhere does.
            if (!target.closest?.('.textLayer span')) d.getSelection()?.removeAllRanges();
            if (e.pointerType !== 'touch') pointerDown.current = true;
        };
        const onPointerUp = () => {
            if (!pointerDown.current) return;
            pointerDown.current = false;
            clearTimeout(timer);
            timer = setTimeout(emitSelection, 0);
        };
        d.addEventListener('selectionchange', onSelectionChange);
        d.addEventListener('pointerdown', onPointerDown);
        d.addEventListener('pointerup', onPointerUp);
        return () => {
            clearTimeout(timer);
            d.removeEventListener('selectionchange', onSelectionChange);
            d.removeEventListener('pointerdown', onPointerDown);
            d.removeEventListener('pointerup', onPointerUp);
        };
    }, [emitSelection]);

    // --- Clearing the selection from the host ----------------------------------------------------
    const clearSelection = useCallback(() => {
        rootRef.current?.ownerDocument.getSelection()?.removeAllRanges();
        emitSelection();
    }, [emitSelection]);

    const clearNonce = props.clearSelectionNonce;
    const lastClear = useRef(clearNonce);
    useEffect(() => {
        if (clearNonce === lastClear.current) return;
        lastClear.current = clearNonce;
        clearSelection();
    }, [clearNonce, clearSelection]);

    useImperativeHandle(ref, () => ({
        clearSelection,
        goTo: (page: number, flashText?: string) => {
            if (positioned.current) navigate(page, flashText);
            else pendingGoTo.current = { page, flashText, nonce: Date.now() };
        },
    }), [clearSelection, navigate]);

    // --- Pressing a highlight ------------------------------------------------------------------
    // Highlights sit under the text layer so text stays selectable through them; a click is hit-tested here.
    const onClick = useCallback((e: ReactMouseEvent<HTMLDivElement>) => {
        const sel = rootRef.current?.ownerDocument.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim() !== '') return;
        const pageEl = (e.target as Element).closest?.<HTMLElement>('[data-page-number]');
        if (!pageEl) return;
        const pageNumber = Number(pageEl.dataset.pageNumber);
        const list = byPageRef.current.get(pageNumber);
        if (!list?.length) return;
        const pageBox = pageEl.getBoundingClientRect();
        const x = (e.clientX - pageBox.left) / pageBox.width;
        const y = (e.clientY - pageBox.top) / pageBox.height;
        for (let i = list.length - 1; i >= 0; i--) {
            if (pointInRects(x, y, list[i].rects)) {
                cb.current.onHighlightPress?.(list[i].id, unionRect(toViewportRects(list[i].rects, pageBox)));
                return;
            }
        }
    }, []);

    // --- Render --------------------------------------------------------------------------------
    const innerWidth = Math.max(box.width, layout.maxWidth + PAGE_PAD * 2);
    const pages: number[] = [];
    if (doc && lib && emptyImages) for (let p = renderFrom; p <= renderTo; p++) pages.push(p);
    const pageLabel = labels?.page ?? ((p: number) => `Page ${p}`);

    return (
        <div
            ref={rootRef}
            className="bkr-root"
            // Inline too: a flex host (the phone's DOM shell) shrank the reader when only the
            // injected stylesheet said so, before it loaded.
            style={{ width: '100%', height: '100%' }}
            data-testid="book-reader"
            data-page={currentPage || undefined}
            data-page-count={doc?.numPages}
            data-scale={doc ? scale.toFixed(3) : undefined}
            tabIndex={0}
            onScroll={onScroll}
            onClick={onClick}
        >
            <div className="bkr-inner" style={{ width: innerWidth, height: layout.total }}>
                {doc && lib && emptyImages && selectionFix && pages.map((p) => (
                    <PageView
                        key={p}
                        pdfjs={lib}
                        doc={doc}
                        pageNumber={p}
                        scale={scale}
                        top={layout.tops[p - 1]}
                        left={Math.floor((innerWidth - layout.widths[p - 1]) / 2)}
                        width={layout.widths[p - 1]}
                        height={layout.heights[p - 1]}
                        highlights={byPage.get(p) ?? EMPTY}
                        maxCanvasPixels={maxCanvasPixels}
                        emptyImages={emptyImages}
                        label={pageLabel(p)}
                        selectionFix={selectionFix}
                        onSize={onSize}
                        onTextReady={onTextReady}
                        onGone={onGone}
                    />
                ))}
            </div>
            {loading && <div className="bkr-status" role="status">{labels?.loading ?? 'Loading…'}</div>}
        </div>
    );
});
