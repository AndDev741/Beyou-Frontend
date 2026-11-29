/**
 * Small pure helpers of the study room's book view: its URL, and the excerpts the book search
 * returns. Kept apart from the components so they are plain unit tests.
 */

/** Deep link into the reader: the study room of `pageId`, book view, that book at that page. */
export function bookHref(pageId: string, sourceId: string, page: number): string {
    return `/notebook/${pageId}/study?view=book&book=${encodeURIComponent(sourceId)}&p=${Math.max(1, Math.round(page))}`;
}

export type BookParams = { view: string | null; book: string | null; page: number | null };

export function readBookParams(params: URLSearchParams): BookParams {
    const raw = Number(params.get("p"));
    return {
        view: params.get("view"),
        book: params.get("book"),
        page: Number.isInteger(raw) && raw >= 1 ? raw : null,
    };
}

export type ExcerptPart = { text: string; match: boolean };

/**
 * A search excerpt split into plain and matched runs. The server marks matches the way Postgres'
 * ts_headline does, with <b>…</b>; nothing else in it is markup, and nothing is rendered as HTML.
 */
export function excerptParts(excerpt: string): ExcerptPart[] {
    const parts: ExcerptPart[] = [];
    let match = false;
    for (const piece of excerpt.split(/(<\/?b>)/i)) {
        if (/^<b>$/i.test(piece)) match = true;
        else if (/^<\/b>$/i.test(piece)) match = false;
        else if (piece) parts.push({ text: piece, match });
    }
    return parts;
}

/** The excerpt as plain text, for flashing it on the page. */
export const excerptText = (excerpt: string): string => excerptParts(excerpt).map((p) => p.text).join("");

let counter = 0;

/**
 * Increasing ids for "go to" requests. The room (citations, the highlights list) and the book view
 * (search, contents, page box) both ask the reader to move; the larger nonce is the later request.
 */
export const nextNonce = (): number => Date.now() * 1000 + (counter++ % 1000);
