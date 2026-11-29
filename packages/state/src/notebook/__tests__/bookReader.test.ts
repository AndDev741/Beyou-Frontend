import { describe, expect, it } from 'vitest';
import {
    canReadSource, cleanQuote, mergeRects, pageLabelFor, shortQuote, sourceCanRetry, sourceNeedsFile,
} from '../bookReader';

describe('which sources the reader offers', () => {
    it('reads a PDF whose file the server kept, and nothing else', () => {
        expect(canReadSource({ kind: 'PDF', hasFile: true })).toBe(true);
        expect(canReadSource({ kind: 'PDF', hasFile: false })).toBe(false);
        expect(canReadSource({ kind: 'PDF' })).toBe(false);
        expect(canReadSource({ kind: 'LINK', hasFile: true })).toBe(false);
    });

    it('asks for the file only on own PDFs added before files were kept', () => {
        expect(sourceNeedsFile({ kind: 'PDF', hasFile: false, inherited: false })).toBe(true);
        expect(sourceNeedsFile({ kind: 'PDF', hasFile: false, inherited: true })).toBe(false);
        expect(sourceNeedsFile({ kind: 'PDF', hasFile: true, inherited: false })).toBe(false);
        expect(sourceNeedsFile({ kind: 'TEXT', hasFile: false, inherited: false })).toBe(false);
    });

    it('offers a retry only for a stored book that failed', () => {
        expect(sourceCanRetry({ kind: 'PDF', hasFile: true, status: 'FAILED' })).toBe(true);
        expect(sourceCanRetry({ kind: 'PDF', hasFile: false, status: 'FAILED' })).toBe(false);
        expect(sourceCanRetry({ kind: 'PDF', hasFile: true, status: 'READY' })).toBe(false);
    });
});

describe('quotes', () => {
    it('collapses the text layer whitespace and cuts at the server limit', () => {
        expect(cleanQuote('  a\n\nb\t c ')).toBe('a b c');
        expect(cleanQuote('x'.repeat(5000))).toHaveLength(4000);
    });

    it('shortens a quote for a chip', () => {
        expect(shortQuote('short')).toBe('short');
        const long = shortQuote('word '.repeat(40), 20);
        expect(long.length).toBeLessThanOrEqual(20);
        expect(long.endsWith('…')).toBe(true);
    });
});

describe('mergeRects', () => {
    it('merges the boxes of one line into one and keeps lines apart', () => {
        const merged = mergeRects([
            { x: 0.1, y: 0.2, w: 0.1, h: 0.02 },
            { x: 0.21, y: 0.2005, w: 0.2, h: 0.02 },
            { x: 0.1, y: 0.23, w: 0.3, h: 0.02 },
        ]);
        expect(merged).toHaveLength(2);
        expect(merged[0].x).toBeCloseTo(0.1);
        expect(merged[0].w).toBeCloseTo(0.31);
    });

    it('clamps to the page and drops slivers', () => {
        const merged = mergeRects([
            { x: -0.1, y: 0.5, w: 0.3, h: 0.02 },
            { x: 0.5, y: 0.6, w: 0.0001, h: 0.02 },
        ]);
        expect(merged).toEqual([{ x: 0, y: 0.5, w: expect.closeTo(0.2), h: expect.closeTo(0.02) }]);
    });

    it('never returns more than the server accepts', () => {
        const many = Array.from({ length: 100 }, (_, i) => ({ x: 0.1, y: i * 0.009, w: 0.5, h: 0.004 }));
        expect(mergeRects(many).length).toBeLessThanOrEqual(64);
    });
});

describe('pageLabelFor', () => {
    it('shows a printed label only when it differs from the position', () => {
        expect(pageLabelFor(3, ['i', 'ii', 'iii'])).toBe('iii');
        expect(pageLabelFor(2, ['1', '2'])).toBeNull();
        expect(pageLabelFor(5, null)).toBeNull();
    });
});
