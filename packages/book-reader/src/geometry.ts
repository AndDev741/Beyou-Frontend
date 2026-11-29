import type { NormRect, ViewportRect } from './types';

/** The shape of a DOMRect this module reads, so tests can pass plain objects. */
export type BoxLike = { left: number; top: number; width: number; height: number };

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Most rectangles a highlight may carry, the server's limit. */
export const MAX_RECTS = 64;

/**
 * The client rects of a selection, made relative to the page box: every value in [0, 1], so they
 * hold at any zoom and on any device. Rects outside the page are cut to it, empty ones dropped.
 */
export function normalizeClientRects(rects: Iterable<BoxLike>, page: BoxLike): NormRect[] {
    if (page.width <= 0 || page.height <= 0) return [];
    const out: NormRect[] = [];
    for (const r of rects) {
        if (r.width < 0.5 || r.height < 0.5) continue;
        const left = Math.max(r.left, page.left);
        const top = Math.max(r.top, page.top);
        const right = Math.min(r.left + r.width, page.left + page.width);
        const bottom = Math.min(r.top + r.height, page.top + page.height);
        if (right <= left || bottom <= top) continue;
        out.push({
            x: (left - page.left) / page.width,
            y: (top - page.top) / page.height,
            w: (right - left) / page.width,
            h: (bottom - top) / page.height,
        });
    }
    return out;
}

/**
 * One rect per line: the text layer gives a box per run of text, often several per line and some
 * nested in others. Clamped to the page, slivers dropped, at most {@link MAX_RECTS}.
 * Same rule as `mergeRects` in @beyou/state, kept here so the reader has no app dependency.
 */
export function mergeLineRects(rects: NormRect[]): NormRect[] {
    const clean = rects
        .map((r) => {
            const x = clamp01(r.x);
            const y = clamp01(r.y);
            return { x, y, w: clamp01(r.x + r.w) - x, h: clamp01(r.y + r.h) - y };
        })
        .filter((r) => r.w > 0.001 && r.h > 0.001)
        .sort((a, b) => a.y - b.y || a.x - b.x);

    const lines: NormRect[] = [];
    for (const r of clean) {
        const last = lines[lines.length - 1];
        const sameLine = last
            && Math.abs(last.y - r.y) < Math.min(last.h, r.h) * 0.5
            && r.x <= last.x + last.w + 0.02;
        if (sameLine) {
            const x = Math.min(last.x, r.x);
            const y = Math.min(last.y, r.y);
            const right = Math.max(last.x + last.w, r.x + r.w);
            const bottom = Math.max(last.y + last.h, r.y + r.h);
            lines[lines.length - 1] = { x, y, w: right - x, h: bottom - y };
        } else {
            lines.push(r);
        }
    }
    return lines.slice(0, MAX_RECTS);
}

/** Normalized rects back to window coordinates, given where the page box is on screen. */
export function toViewportRects(rects: NormRect[], page: BoxLike): ViewportRect[] {
    return rects.map((r) => ({
        x: page.left + r.x * page.width,
        y: page.top + r.y * page.height,
        width: r.w * page.width,
        height: r.h * page.height,
    }));
}

/** The smallest box around all the given boxes (an empty box at 0,0 for none). */
export function unionRect(rects: ViewportRect[]): ViewportRect {
    if (rects.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const r of rects) {
        left = Math.min(left, r.x);
        top = Math.min(top, r.y);
        right = Math.max(right, r.x + r.width);
        bottom = Math.max(bottom, r.y + r.height);
    }
    return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Whether a point given relative to the page box (0..1) falls in one of the rects, with a little slack. */
export function pointInRects(x: number, y: number, rects: NormRect[], slack = 0.002): boolean {
    return rects.some((r) => x >= r.x - slack && x <= r.x + r.w + slack && y >= r.y - slack && y <= r.y + r.h + slack);
}
