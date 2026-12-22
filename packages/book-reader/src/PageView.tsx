import { memo, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { looksBlack, type EmptyImageProbe, type OpIndexes } from './emptyImages';
import { mergeLineRects, normalizeClientRects } from './geometry';
import type { PageSize } from './layout';
import type { PdfjsLib } from './pdfjs';
import type { SelectionFix } from './selectionFix';
import { buildLayerIndex, clientRectsForOffsets, findTextRange, type LayerIndex } from './text';
import type { NormRect, ReaderHighlight } from './types';

/** What the reader can ask of a page that is on screen. */
export type PageHandle = {
    pageNumber: number;
    element(): HTMLDivElement | null;
    textLayer(): HTMLDivElement | null;
    /** The text layer's string and nodes, once the layer rendered. */
    index(): LayerIndex | null;
    /** Flashes `text` if found on the page, else the whole page. Returns the flashed rects (null = the page). */
    flash(text?: string): NormRect[] | null;
};

type Props = {
    pdfjs: PdfjsLib;
    doc: PDFDocumentProxy;
    pageNumber: number;
    scale: number;
    top: number;
    left: number;
    width: number;
    height: number;
    highlights: ReaderHighlight[];
    maxCanvasPixels: number;
    emptyImages: EmptyImageProbe;
    label: string;
    selectionFix: SelectionFix;
    onSize(pageNumber: number, size: PageSize): void;
    onTextReady(handle: PageHandle, itemCount: number): void;
    onGone(pageNumber: number): void;
};

const FLASH_MS = 2500;

const sizeLayer = (layer: HTMLElement, width: number, height: number) => {
    layer.style.width = `${width}px`;
    layer.style.height = `${height}px`;
};

const pct = (n: number) => `${(n * 100).toFixed(3)}%`;

function PageViewImpl(props: Props) {
    const { pdfjs, doc, pageNumber, scale, top, left, width, height, highlights, maxCanvasPixels, emptyImages, label } = props;
    const elRef = useRef<HTMLDivElement>(null);
    const canvasHostRef = useRef<HTMLDivElement>(null);
    const layerRef = useRef<HTMLDivElement>(null);
    const indexRef = useRef<LayerIndex | null>(null);
    const readyRef = useRef(false);
    /** Images on this page with no data, once looked for. Zooming reuses the answer. */
    const emptyOps = useRef<{ page: PDFPageProxy; ops: OpIndexes } | null>(null);
    const [page, setPage] = useState<PDFPageProxy | null>(null);
    const [flash, setFlash] = useState<{ key: number; rects: NormRect[] | null } | null>(null);

    // Callbacks change identity with the parent's renders; effects read the latest through a ref.
    const cb = useRef(props);
    cb.current = props;

    const handle = useRef<PageHandle>({
        pageNumber,
        element: () => elRef.current,
        textLayer: () => layerRef.current,
        index: () => {
            if (!readyRef.current || !layerRef.current) return null;
            indexRef.current ??= buildLayerIndex(layerRef.current);
            return indexRef.current;
        },
        flash: (text?: string) => {
            const el = elRef.current;
            const index = handle.current.index();
            let rects: NormRect[] | null = null;
            if (el && index && text) {
                const found = findTextRange(index.text, text);
                if (found) {
                    const box = el.getBoundingClientRect();
                    const merged = mergeLineRects(normalizeClientRects(clientRectsForOffsets(index, found.start, found.end), box));
                    if (merged.length) rects = merged;
                }
            }
            setFlash({ key: Date.now(), rects });
            return rects;
        },
    });

    useEffect(() => {
        if (!flash) return undefined;
        const timer = setTimeout(() => setFlash(null), FLASH_MS);
        return () => clearTimeout(timer);
    }, [flash]);

    // The page proxy, and its real size (the layout assumed page 1's until now).
    useEffect(() => {
        let alive = true;
        doc.getPage(pageNumber).then((p) => {
            if (!alive) return;
            setPage(p);
            const vp = p.getViewport({ scale: 1 });
            cb.current.onSize(pageNumber, { w: vp.width, h: vp.height });
        }).catch(() => { /* a destroyed document rejects pending pages */ });
        return () => {
            alive = false;
        };
    }, [doc, pageNumber]);

    // The canvas. A fresh one per render, swapped in when done, so zooming never shows a blank page.
    useEffect(() => {
        const host = canvasHostRef.current;
        if (!page || !host) return undefined;
        const viewport = page.getViewport({ scale });
        const ratio = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
        const pixels = viewport.width * viewport.height;
        const output = Math.max(0.25, Math.min(ratio, Math.sqrt(maxCanvasPixels / Math.max(1, pixels))));
        const canvas = host.ownerDocument.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width * output));
        canvas.height = Math.max(1, Math.floor(viewport.height * output));
        canvas.setAttribute('aria-hidden', 'true');
        let finished = false;
        let cancelled = false;
        const draw = (operationsFilter: (index: number, list: { fnArray: number[]; argsArray: unknown[][] }) => boolean) => page.render({
            canvas,
            viewport,
            transform: output !== 1 ? [output, 0, 0, output, 0, 0] : undefined,
            operationsFilter,
        });
        const known = emptyOps.current?.page === page ? emptyOps.current.ops : null;
        const suspects = new Set<number>();
        let task = draw((index, { fnArray, argsArray }) => {
            if (known) return !known.has(index);
            if (fnArray[index] === pdfjs.OPS.paintImageXObject && looksBlack(page, argsArray[index]?.[0], host.ownerDocument)) {
                suspects.add(index);
            }
            return true;
        });
        task.promise.then(async () => {
            if (!known) {
                const ops = await emptyImages.check(pageNumber, suspects);
                if (cancelled) return;
                emptyOps.current = { page, ops };
                if (ops.size > 0) {
                    task = draw((index) => !ops.has(index));
                    await task.promise;
                }
            }
            if (cancelled) return;
            finished = true;
            const old = host.querySelector('canvas');
            if (old) {
                old.replaceWith(canvas);
                old.width = 0;
                old.height = 0;
            } else {
                host.append(canvas);
            }
        }).catch(() => { /* cancelled by a newer render or the page leaving */ });
        return () => {
            cancelled = true;
            if (!finished) task.cancel();
        };
    }, [pdfjs, page, pageNumber, scale, maxCanvasPixels, emptyImages]);

    // The text layer: built once per page; zoom only changes the CSS scale variable on the page.
    useEffect(() => {
        const layer = layerRef.current;
        if (!page || !layer) return undefined;
        let alive = true;
        let textLayer: InstanceType<PdfjsLib['TextLayer']> | null = null;
        page.getTextContent().then((content) => {
            if (!alive) return undefined;
            textLayer = new pdfjs.TextLayer({
                textContentSource: content,
                container: layer,
                viewport: page.getViewport({ scale: cb.current.scale }),
            });
            // pdf.js sizes the layer with CSS round(), which web views before Chrome 125 and
            // Safari 15.4 drop. Plain pixels from the page box work everywhere.
            sizeLayer(layer, cb.current.width, cb.current.height);
            return textLayer.render().then(() => {
                if (!alive) return;
                readyRef.current = true;
                indexRef.current = null;
                cb.current.selectionFix.register(layer);
                const items = content.items.filter((item) => 'str' in item && item.str.trim() !== '').length;
                cb.current.onTextReady(handle.current, items);
            });
        }).catch(() => { /* cancelled */ });
        return () => {
            alive = false;
            readyRef.current = false;
            indexRef.current = null;
            textLayer?.cancel();
            cb.current.selectionFix.unregister(layer);
            layer.replaceChildren();
        };
    }, [page, pdfjs]);

    // Zoom changes the page box; the layer follows in pixels (see above).
    useEffect(() => {
        if (layerRef.current && readyRef.current) sizeLayer(layerRef.current, width, height);
    }, [width, height]);

    // Leaving the window: free the canvas memory now rather than at the next GC.
    useEffect(() => () => {
        const canvas = canvasHostRef.current?.querySelector('canvas');
        if (canvas) {
            canvas.width = 0;
            canvas.height = 0;
        }
        cb.current.onGone(pageNumber);
    }, [pageNumber]);

    useEffect(() => () => {
        page?.cleanup();
    }, [page]);

    const totalScale = page ? scale * (page.userUnit || 1) : scale;

    return (
        <div
            ref={elRef}
            className="bkr-page"
            data-testid={`book-page-${pageNumber}`}
            data-page-number={pageNumber}
            role="region"
            aria-label={label}
            style={{
                top,
                left,
                width,
                height,
                // The text layer sizes its runs from these, exactly like pdf.js's own viewer.
                ['--scale-factor' as string]: String(scale),
                ['--total-scale-factor' as string]: String(totalScale),
                ['--scale-round-x' as string]: '1px',
                ['--scale-round-y' as string]: '1px',
            }}
        >
            <div ref={canvasHostRef} className="bkr-canvas-host" />
            <div className="bkr-hl-layer">
                {highlights.map((h) => {
                    const last = h.rects[h.rects.length - 1];
                    return h.rects.map((r, i) => (
                        <div
                            key={`${h.id}-${i}`}
                            className="bkr-hl"
                            data-color={h.color}
                            data-highlight-id={h.id}
                            data-testid={i === 0 ? `book-highlight-${h.id}` : undefined}
                            style={{ left: pct(r.x), top: pct(r.y), width: pct(r.w), height: pct(r.h) }}
                        />
                    )).concat(h.hasNote && last ? [(
                        <div
                            key={`${h.id}-note`}
                            className="bkr-hl-note"
                            data-highlight-note={h.id}
                            style={{ left: pct(last.x + last.w), top: pct(last.y) }}
                        />
                    )] : []);
                })}
            </div>
            <div ref={layerRef} className="textLayer" />
            {flash && (
                <div className="bkr-flash-layer" key={flash.key} data-testid="book-flash">
                    {flash.rects
                        ? flash.rects.map((r, i) => (
                            <div key={i} className="bkr-flash" style={{ left: pct(r.x), top: pct(r.y), width: pct(r.w), height: pct(r.h) }} />
                        ))
                        : <div className="bkr-flash-page" />}
                </div>
            )}
        </div>
    );
}

export const PageView = memo(PageViewImpl);
