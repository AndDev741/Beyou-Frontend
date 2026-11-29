import { describe, expect, it } from 'vitest';
import { computeLayout, fitWidthScale, mostVisiblePage, PAGE_GAP, PAGE_PAD, pagesInBand } from '../layout';

const sizes = Array.from({ length: 10 }, () => ({ w: 600, h: 800 }));

describe('computeLayout', () => {
    it('stacks pages with a gap and pads the ends', () => {
        const l = computeLayout(sizes, 0.5);
        expect(l.tops[0]).toBe(PAGE_PAD);
        expect(l.tops[1]).toBe(PAGE_PAD + 400 + PAGE_GAP);
        expect(l.total).toBe(PAGE_PAD * 2 + 10 * 400 + 9 * PAGE_GAP);
        expect(l.maxWidth).toBe(300);
    });

    it('places page N before it ever rendered', () => {
        const l = computeLayout(sizes, 1);
        expect(l.tops[6]).toBe(PAGE_PAD + 6 * (800 + PAGE_GAP));
    });
});

describe('which pages are near', () => {
    const l = computeLayout(sizes, 1);

    it('lists the pages touching a band', () => {
        expect(pagesInBand(l, 0, 900)).toEqual([1, 2]);
        expect(pagesInBand(l, l.tops[4] + 10, l.tops[4] + 20)).toEqual([5, 5]);
        expect(pagesInBand(l, -500, -100)).toEqual([1, 1]);
    });

    it('picks the page that covers most of the viewport', () => {
        expect(mostVisiblePage(l, l.tops[2] - 100, 700)).toBe(3);
        expect(mostVisiblePage(l, l.tops[2] + 600, 700)).toBe(4);
    });
});

describe('fitWidthScale', () => {
    it('fits the page into the container minus padding', () => {
        expect(fitWidthScale(632, 600)).toBeCloseTo(1);
        expect(fitWidthScale(0, 600)).toBe(1);
    });
});
