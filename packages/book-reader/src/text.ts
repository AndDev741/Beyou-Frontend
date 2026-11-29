/**
 * Text of a page's text layer, as one string, and the pure searches over it.
 *
 * pdf.js draws each run of text as a transparent span and breaks lines with <br>. A Range's
 * toString() skips the <br>s and glues the last word of a line to the first of the next, so the
 * reader builds its own string: the spans' text, with "\n" for every <br>. Quotes, the text around
 * them and the search that flashes a cited passage all read that string.
 */

/** Characters of context kept on each side of a quote (the server accepts up to 200). */
export const CONTEXT_CHARS = 100;

/** Longest quote the server accepts. */
export const MAX_QUOTE_CHARS = 4000;

const collapse = (s: string) => s.replace(/\s+/g, ' ');

export type QuoteContext = { quote: string; prefix: string; suffix: string };

/**
 * The quote between two offsets of the page text, with up to `size` characters before and after it.
 * Whitespace is collapsed the way the server stores quotes.
 */
export function contextAround(text: string, start: number, end: number, size = CONTEXT_CHARS): QuoteContext {
    const from = Math.max(0, Math.min(start, end));
    const to = Math.min(text.length, Math.max(start, end));
    const quote = collapse(text.slice(from, to)).trim().slice(0, MAX_QUOTE_CHARS);
    const before = collapse(text.slice(0, from)).trimStart();
    const after = collapse(text.slice(to)).trimEnd();
    return {
        quote,
        prefix: before.slice(Math.max(0, before.length - size)).trim(),
        suffix: after.slice(0, size).trim(),
    };
}

type Folded = { chars: string; map: number[] };

/**
 * The text reduced to what survives a different extractor: no whitespace, no soft hyphens, lower
 * case, compatibility forms unfolded (the "ﬁ" ligature becomes "fi"). `map[i]` is the index in the
 * original text of the i-th folded character.
 */
function fold(text: string): Folded {
    let chars = '';
    const map: number[] = [];
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (/\s/.test(c) || c === '­') continue;
        const folded = c.normalize('NFKC').toLowerCase();
        for (const f of folded) {
            if (/\s/.test(f)) continue;
            chars += f;
            map.push(i);
        }
    }
    return { chars, map };
}

const MIN_MATCH = 12;

/**
 * Where `needle` sits in `haystack`, ignoring whitespace, case and ligatures, so a passage the
 * server extracted with another tool still lands on the right words. Long needles are tried whole,
 * then by their start, then by their middle. Returns offsets into `haystack`, or null.
 */
export function findTextRange(haystack: string, needle: string): { start: number; end: number } | null {
    // Excerpts may carry ellipses where they were cut: search the longest piece between them.
    const piece = needle
        .split(/…|\.\.\./)
        .map((s) => s.trim())
        .sort((a, b) => b.length - a.length)[0] ?? '';
    const n = fold(piece).chars;
    if (n.length === 0) return null;
    const h = fold(haystack);

    const candidates: string[] = [];
    const push = (s: string) => {
        if (s.length >= Math.min(MIN_MATCH, n.length) && !candidates.includes(s)) candidates.push(s);
    };
    push(n.slice(0, 400));
    push(n.slice(0, 120));
    push(n.slice(0, 60));
    push(n.slice(0, 30));
    if (n.length > 80) {
        const mid = Math.floor(n.length / 2);
        push(n.slice(mid - 30, mid + 30));
    }
    if (n.length > 40) push(n.slice(-30));

    for (const c of candidates) {
        const at = h.chars.indexOf(c);
        if (at >= 0) {
            return { start: h.map[at], end: h.map[at + c.length - 1] + 1 };
        }
    }
    return null;
}

// --- DOM side -------------------------------------------------------------------------------

export type LayerEntry = { node: Node; start: number; length: number };

export type LayerIndex = { text: string; entries: LayerEntry[] };

/** Walks a text layer once: its text nodes and <br>s in document order, and the string they make. */
export function buildLayerIndex(layer: Element): LayerIndex {
    const doc = layer.ownerDocument;
    const view = doc.defaultView;
    const SHOW_TEXT = view?.NodeFilter?.SHOW_TEXT ?? 4;
    const SHOW_ELEMENT = view?.NodeFilter?.SHOW_ELEMENT ?? 1;
    const walker = doc.createTreeWalker(layer, SHOW_TEXT | SHOW_ELEMENT);
    const entries: LayerEntry[] = [];
    let text = '';
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeType === 3) {
            const data = (node as Text).data;
            if (data.length === 0) continue;
            entries.push({ node, start: text.length, length: data.length });
            text += data;
        } else if ((node as Element).tagName === 'BR') {
            entries.push({ node, start: text.length, length: 1 });
            text += '\n';
        }
    }
    return { text, entries };
}

/** The offset in the layer's string of a DOM boundary point (a Range's start or end). */
export function offsetOfPoint(index: LayerIndex, container: Node, offset: number): number {
    if (container.nodeType === 3) {
        const entry = index.entries.find((e) => e.node === container);
        if (entry) return entry.start + Math.min(offset, entry.length);
    }
    const probe = container.ownerDocument!.createRange();
    try {
        probe.setStart(container, offset);
    } catch {
        return index.text.length;
    }
    probe.collapse(true);
    for (const e of index.entries) {
        // The first text node (or <br>) at or after the point starts where the point is.
        if (probe.comparePoint(e.node, 0) >= 0) return e.start;
    }
    return index.text.length;
}

/**
 * The on-screen boxes of the text between two offsets. Only text is measured, never element boxes,
 * so spacer elements in the layer add nothing.
 */
export function clientRectsForOffsets(index: LayerIndex, start: number, end: number): DOMRect[] {
    const rects: DOMRect[] = [];
    if (end <= start) return rects;
    for (const e of index.entries) {
        if (e.start + e.length <= start) continue;
        if (e.start >= end) break;
        if (e.node.nodeType !== 3) continue;
        const range = e.node.ownerDocument!.createRange();
        range.setStart(e.node, Math.max(0, start - e.start));
        range.setEnd(e.node, Math.min(e.length, end - e.start));
        for (const r of Array.from(range.getClientRects())) rects.push(r);
    }
    return rects;
}
