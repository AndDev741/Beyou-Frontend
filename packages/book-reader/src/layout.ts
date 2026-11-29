/**
 * Where every page sits in the scroll area, computed rather than measured.
 *
 * Only the pages near the viewport exist in the DOM. The rest are numbers here: each page is as big
 * as page 1 until it loads and says otherwise, so the scroll height is right from the first paint and
 * "go to page 600" is one assignment to scrollTop, before page 600 was ever rendered.
 */

export type PageSize = { w: number; h: number };

export type Layout = {
    /** Top of each page in the scroll area, CSS px (index 0 = page 1). */
    tops: number[];
    heights: number[];
    widths: number[];
    /** Full scroll height. */
    total: number;
    /** Widest page, for horizontal scrolling when zoomed in. */
    maxWidth: number;
};

export const PAGE_GAP = 12;
export const PAGE_PAD = 16;

export const MIN_SCALE = 0.25;
export const MAX_SCALE = 5;

export const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

export function computeLayout(sizes: PageSize[], scale: number, gap = PAGE_GAP, pad = PAGE_PAD): Layout {
    const tops: number[] = new Array(sizes.length);
    const heights: number[] = new Array(sizes.length);
    const widths: number[] = new Array(sizes.length);
    let y = pad;
    let maxWidth = 0;
    for (let i = 0; i < sizes.length; i++) {
        const w = Math.floor(sizes[i].w * scale);
        const h = Math.floor(sizes[i].h * scale);
        tops[i] = y;
        heights[i] = h;
        widths[i] = w;
        if (w > maxWidth) maxWidth = w;
        y += h + gap;
    }
    return { tops, heights, widths, total: sizes.length ? y - gap + pad : 0, maxWidth };
}

/** Index of the last page whose top is at or above `y` (0 when `y` is above every page). */
function pageAt(layout: Layout, y: number): number {
    let lo = 0;
    let hi = layout.tops.length - 1;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (layout.tops[mid] <= y) lo = mid;
        else hi = mid - 1;
    }
    return lo;
}

/** 1-based first and last page touching the band [top, bottom]. */
export function pagesInBand(layout: Layout, top: number, bottom: number): [number, number] {
    if (layout.tops.length === 0) return [1, 0];
    return [pageAt(layout, top) + 1, pageAt(layout, bottom) + 1];
}

/** The 1-based page that covers the most of the viewport [top, top + height]. */
export function mostVisiblePage(layout: Layout, top: number, height: number): number {
    if (layout.tops.length === 0) return 1;
    const bottom = top + height;
    const [first, last] = pagesInBand(layout, top, bottom);
    let best = first;
    let bestSeen = -1;
    for (let p = first; p <= last; p++) {
        const t = layout.tops[p - 1];
        const seen = Math.min(bottom, t + layout.heights[p - 1]) - Math.max(top, t);
        if (seen > bestSeen + 0.5) {
            best = p;
            bestSeen = seen;
        }
    }
    return best;
}

/** The scale at which a page of `pageWidth` points fills `containerWidth` minus the side padding. */
export function fitWidthScale(containerWidth: number, pageWidth: number, pad = PAGE_PAD): number {
    if (containerWidth <= 0 || pageWidth <= 0) return 1;
    return clampScale((containerWidth - pad * 2) / pageWidth);
}
