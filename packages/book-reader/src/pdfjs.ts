/// <reference path="./pdfjs-worker.d.ts" />
/**
 * Loading pdf.js, always the LEGACY build: the modern one leans on browser features iOS web views
 * before 17 lack, and the same package runs inside the phone app's web view.
 *
 * Imported dynamically, so a host bundle only pays for pdf.js when a book opens.
 */
export type PdfjsLib = typeof import('pdfjs-dist/legacy/build/pdf.mjs');

let lib: Promise<PdfjsLib> | null = null;
let fakeWorker: Promise<unknown> | null = null;

export async function loadPdfjs(workerSrc?: string): Promise<PdfjsLib> {
    lib ??= import('pdfjs-dist/legacy/build/pdf.mjs');
    const pdfjs = await lib;
    if (workerSrc) {
        if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
        return pdfjs;
    }
    const g = globalThis as { pdfjsWorker?: unknown };
    if (!pdfjs.GlobalWorkerOptions.workerSrc && !g.pdfjsWorker) {
        // No worker URL: pdf.js looks for `globalThis.pdfjsWorker` and runs the parser in this
        // thread. Slower on big books, but works in a host that cannot ship a worker file.
        fakeWorker ??= import('pdfjs-dist/legacy/build/pdf.worker.mjs').then((mod) => {
            g.pdfjsWorker = mod;
            return mod;
        });
        await fakeWorker;
    }
    return pdfjs;
}

type Ref = { num: number; gen: number };

type DestDoc = {
    getDestination(id: string): Promise<unknown[] | null>;
    getPageIndex(ref: Ref): Promise<number>;
    numPages: number;
};

/** A named or explicit destination as a 1-based page, or null. */
export async function resolveDestination(doc: DestDoc, dest: string | unknown[]): Promise<number | null> {
    const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
    if (!Array.isArray(explicit) || explicit.length === 0) return null;
    const target = explicit[0];
    let index: number | null = null;
    if (typeof target === 'number' && Number.isInteger(target)) {
        index = target;
    } else if (target && typeof target === 'object' && 'num' in target) {
        index = await doc.getPageIndex(target as Ref);
    }
    if (index == null || index < 0 || index >= doc.numPages) return null;
    return index + 1;
}
