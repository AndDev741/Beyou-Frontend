import { describe, expect, it } from 'vitest';
import { MAX_RECTS, mergeLineRects, normalizeClientRects, pointInRects, toViewportRects, unionRect } from '../geometry';

const page = { left: 100, top: 50, width: 400, height: 800 };

describe('normalizeClientRects', () => {
    it('makes client rects relative to the page box', () => {
        const [r] = normalizeClientRects([{ left: 140, top: 130, width: 200, height: 16 }], page);
        expect(r.x).toBeCloseTo(0.1);
        expect(r.y).toBeCloseTo(0.1);
        expect(r.w).toBeCloseTo(0.5);
        expect(r.h).toBeCloseTo(0.02);
    });

    it('cuts rects to the page and drops what falls outside or has no size', () => {
        const rects = normalizeClientRects([
            { left: 50, top: 60, width: 100, height: 20 }, // starts left of the page
            { left: 600, top: 60, width: 50, height: 20 }, // right of the page
            { left: 200, top: 200, width: 0, height: 20 }, // empty
        ], page);
        expect(rects).toHaveLength(1);
        expect(rects[0].x).toBe(0);
        expect(rects[0].w).toBeCloseTo(50 / 400);
    });

    it('returns nothing for a page with no box', () => {
        expect(normalizeClientRects([{ left: 0, top: 0, width: 10, height: 10 }], { left: 0, top: 0, width: 0, height: 0 })).toEqual([]);
    });
});

describe('mergeLineRects', () => {
    it('gives one rect per line from the runs of a text layer', () => {
        const merged = mergeLineRects([
            { x: 0.1, y: 0.2, w: 0.1, h: 0.02 },
            { x: 0.2, y: 0.2005, w: 0.2, h: 0.02 },
            { x: 0.12, y: 0.201, w: 0.05, h: 0.018 }, // nested in the first run
            { x: 0.1, y: 0.23, w: 0.3, h: 0.02 },
        ]);
        expect(merged).toHaveLength(2);
        expect(merged[0].x).toBeCloseTo(0.1);
        expect(merged[0].w).toBeCloseTo(0.3);
        expect(merged[1].y).toBeCloseTo(0.23);
    });

    it('keeps two columns on the same height apart', () => {
        const merged = mergeLineRects([
            { x: 0.05, y: 0.3, w: 0.35, h: 0.02 },
            { x: 0.55, y: 0.3, w: 0.35, h: 0.02 },
        ]);
        expect(merged).toHaveLength(2);
    });

    it('caps at the server limit', () => {
        const many = Array.from({ length: 200 }, (_, i) => ({ x: 0.1, y: i * 0.0049, w: 0.5, h: 0.003 }));
        expect(mergeLineRects(many).length).toBe(MAX_RECTS);
    });
});

describe('back to the screen', () => {
    it('maps page-relative rects to window coordinates and boxes them', () => {
        const rects = toViewportRects([{ x: 0.1, y: 0.1, w: 0.5, h: 0.02 }, { x: 0.1, y: 0.13, w: 0.25, h: 0.02 }], page);
        expect(rects[0]).toEqual({ x: 140, y: 130, width: 200, height: 16 });
        const union = unionRect(rects);
        expect(union.x).toBeCloseTo(140);
        expect(union.y).toBeCloseTo(130);
        expect(union.width).toBeCloseTo(200);
        expect(union.height).toBeCloseTo(0.05 * 800);
    });

    it('hit-tests a point against highlight rects', () => {
        const rects = [{ x: 0.1, y: 0.1, w: 0.5, h: 0.02 }];
        expect(pointInRects(0.3, 0.11, rects)).toBe(true);
        expect(pointInRects(0.3, 0.2, rects)).toBe(false);
    });
});
