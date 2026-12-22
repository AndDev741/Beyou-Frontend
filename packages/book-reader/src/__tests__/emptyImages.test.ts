import { describe, expect, it, vi } from 'vitest';
import type { PDFDocumentLoadingTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createEmptyImageProbe } from '../emptyImages';
import { loadPdfjs } from '../pdfjs';

// pdf.js expects Node 22 or newer when it runs outside a browser, and CI runs the tests on Node 20.
const promises = Promise as unknown as { withResolvers?: () => unknown };
promises.withResolvers ??= () => {
    let resolve: unknown;
    let reject: unknown;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
};

const SIDE = 20;

/** One page painting two RGB images: Im1 names an outside file and holds no bytes, Im2 is really black. */
function pdf(): Uint8Array {
    const black = '\0'.repeat(SIDE * SIDE * 3);
    const image = `/Type /XObject /Subtype /Image /Width ${SIDE} /Height ${SIDE} /ColorSpace /DeviceRGB /BitsPerComponent 8`;
    const content = 'q 200 0 0 200 0 0 cm /Im1 Do Q q 50 0 0 50 9 9 cm /Im2 Do Q';
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << /XObject << /Im1 5 0 R /Im2 6 0 R >> >> >>',
        `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
        `<< ${image} /F (data/res/img_1.jpg) /FFilter /DCTDecode /Length 0 >>\nstream\n\nendstream`,
        `<< ${image} /Length ${black.length} >>\nstream\n${black}\nendstream`,
    ];
    let out = '%PDF-1.7\n';
    const offsets = objects.map((body, i) => {
        const at = out.length;
        out += `${i + 1} 0 obj\n${body}\nendobj\n`;
        return at;
    });
    const xref = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
        + offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')
        + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return Uint8Array.from(out, (c) => c.charCodeAt(0));
}

describe('the empty image probe, against the real pdf.js', () => {
    it('finds the image with no data and leaves the really black one alone', async () => {
        const pdfjs = await loadPdfjs();
        const open = () => pdfjs.getDocument({ data: pdf(), isOffscreenCanvasSupported: false });
        const task = open();
        const { fnArray } = await (await (await task.promise).getPage(1)).getOperatorList();
        const images = fnArray.flatMap((fn, i) => (fn === pdfjs.OPS.paintImageXObject ? [i] : []));
        expect(images).toHaveLength(2);

        const probe = createEmptyImageProbe(open);
        expect([...await probe.check(1, new Set(images))]).toEqual([images[0]]);
        probe.destroy();
        await task.destroy();
    });
});

describe('the probe stays out of the way', () => {
    it('does not open the file again for a page with no suspects', async () => {
        const open = vi.fn();
        expect((await createEmptyImageProbe(open).check(1, new Set())).size).toBe(0);
        expect(open).not.toHaveBeenCalled();
    });

    it('skips nothing when the second look fails', async () => {
        const probe = createEmptyImageProbe(() => ({
            promise: Promise.reject(new Error('offline')), destroy: async () => {},
        }) as unknown as PDFDocumentLoadingTask);
        expect((await probe.check(1, new Set([3]))).size).toBe(0);
    });
});
