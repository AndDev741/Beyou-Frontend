/**
 * Images a PDF names but does not contain.
 *
 * Some files point their pictures at files outside the PDF and carry zero bytes for them (seen on
 * a manual that had been through an online unlocker). pdf.js pads the missing pixels with zeros and
 * paints a solid black rectangle, which buries the text when the picture is a page background.
 * Other viewers skip such an image, and so does the reader.
 *
 * On the normal path the worker answers with a finished bitmap, where "no data" and "really black"
 * look the same. So a black image is only a suspect, and `createEmptyImageProbe` asks again with
 * bitmaps turned off, where an empty image has no pixel data. Books without a black image never
 * pay for the second look.
 *
 * Covers unfiltered 8-bit RGB and 1-bit grey, the ones pdf.js hands over as they are in the file.
 */
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';

/** Positions in a page's operator list. */
export type OpIndexes = ReadonlySet<number>;

/** Which of `suspects` on a page have no data. Never rejects: when in doubt, nothing is skipped. */
export type EmptyImageProbe = {
    check(pageNumber: number, suspects: OpIndexes): Promise<OpIndexes>;
    destroy(): void;
};

type ImageObject = { data?: ArrayLike<number> | null; bitmap?: CanvasImageSource | null } | null;
type ObjectPool = { get(id: string, callback?: (value: unknown) => void): unknown };

const NONE: OpIndexes = new Set();
const SAMPLE = 8;

const poolOf = (page: PDFPageProxy, id: string) =>
    (id.startsWith('g_') ? page.commonObjs : page.objs) as unknown as ObjectPool;

/** Whether a decoded image that is about to be painted is opaque black in every sampled pixel. */
export function looksBlack(page: PDFPageProxy, id: unknown, doc: Document): boolean {
    if (typeof id !== 'string') return false;
    try {
        const image = poolOf(page, id).get(id) as ImageObject;
        if (!image) return false;
        if (!image.bitmap) return image.data?.length === 0;
        const canvas = doc.createElement('canvas');
        canvas.width = SAMPLE;
        canvas.height = SAMPLE;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) return false;
        context.drawImage(image.bitmap, 0, 0, SAMPLE, SAMPLE);
        const { data } = context.getImageData(0, 0, SAMPLE, SAMPLE);
        for (let i = 0; i < data.length; i += 4) {
            if (data[i] || data[i + 1] || data[i + 2] || data[i + 3] !== 255) return false;
        }
        return true;
    } catch {
        return false; // not decoded yet, or already released
    }
}

/** `open` loads the same file with `isOffscreenCanvasSupported: false`; it is called at most once. */
export function createEmptyImageProbe(open: () => PDFDocumentLoadingTask): EmptyImageProbe {
    let task: PDFDocumentLoadingTask | null = null;
    let destroyed = false;

    const find = async (doc: PDFDocumentProxy, pageNumber: number, suspects: OpIndexes) => {
        const page = await doc.getPage(pageNumber);
        const { argsArray } = await page.getOperatorList();
        const empty = new Set<number>();
        for (const index of suspects) {
            const id: unknown = argsArray[index]?.[0];
            if (typeof id !== 'string') continue;
            const image = await new Promise<ImageObject>((resolve) => {
                poolOf(page, id).get(id, (value) => resolve(value as ImageObject));
            });
            if (image && !image.bitmap && image.data?.length === 0) empty.add(index);
        }
        page.cleanup();
        return empty;
    };

    return {
        async check(pageNumber, suspects) {
            if (destroyed || suspects.size === 0) return NONE;
            try {
                task ??= open();
                return await find(await task.promise, pageNumber, suspects);
            } catch {
                return NONE;
            }
        },
        destroy() {
            destroyed = true;
            void task?.destroy().catch(() => { /* already gone */ });
        },
    };
}
