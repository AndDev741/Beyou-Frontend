import type { BookQuickAction, NormRect } from '@beyou/types/notebook/book';
import { MAX_BOOK_QUOTE_LENGTH } from '@beyou/types/notebook/book';
import type { NotebookSource } from '@beyou/types/notebook/notebook';

/**
 * Rules the web and the phone reader share. Pure, so both clients answer the same way and the
 * rules are unit tests.
 */

/** A source the reader can open: a PDF the server kept the file of. */
export const canReadSource = (source: Pick<NotebookSource, 'kind' | 'hasFile'>): boolean =>
    source.kind === 'PDF' && source.hasFile === true;

/**
 * A PDF added before the server kept files: readable once the person attaches the file again.
 * Inherited sources are attached from the page that owns them, so they are not offered here.
 */
export const sourceNeedsFile = (source: Pick<NotebookSource, 'kind' | 'hasFile' | 'inherited'>): boolean =>
    source.kind === 'PDF' && source.hasFile !== true && !source.inherited;

/** A stored book whose reading failed or stopped part way, which the server can pick up again. */
export const sourceCanRetry = (source: Pick<NotebookSource, 'kind' | 'hasFile' | 'status'>): boolean =>
    canReadSource(source) && source.status === 'FAILED';

/** The i18n key that words a quick action as the question sent to the tutor. */
export const QUICK_ACTION_MESSAGE_KEY: Record<BookQuickAction, string> = {
    EXPLAIN: 'NotebookBookAskExplain',
    SIMPLIFY: 'NotebookBookAskSimplify',
    EXAMPLE: 'NotebookBookAskExample',
    TRANSLATE: 'NotebookBookAskTranslate',
    QUIZ: 'NotebookBookAskQuiz',
};

/** The i18n key of a quick action's button label. */
export const QUICK_ACTION_LABEL_KEY: Record<BookQuickAction, string> = {
    EXPLAIN: 'NotebookBookActionExplain',
    SIMPLIFY: 'NotebookBookActionSimplify',
    EXAMPLE: 'NotebookBookActionExample',
    TRANSLATE: 'NotebookBookActionTranslate',
    QUIZ: 'NotebookBookActionQuiz',
};

/**
 * A selection made ready for the server: whitespace from the PDF's text layer collapsed, and cut
 * to what a highlight, a passage or a quote block accepts.
 */
export function cleanQuote(text: string): string {
    const collapsed = text.replace(/\s+/g, ' ').trim();
    return collapsed.length > MAX_BOOK_QUOTE_LENGTH ? collapsed.slice(0, MAX_BOOK_QUOTE_LENGTH) : collapsed;
}

/** The quote as one short line, for chips and lists. */
export function shortQuote(text: string, max = 90): string {
    const clean = text.replace(/\s+/g, ' ').trim();
    return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * The rectangles a browser gives for a selection, made fit to store: clamped to the page, slivers
 * dropped, and the many boxes one line of a PDF's text layer produces merged into one per line.
 * At most 64, the server's limit.
 */
export function mergeRects(rects: NormRect[]): NormRect[] {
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
    return lines.slice(0, 64);
}

/** "p. 196 (214)" when the PDF labels its pages differently from their position, else "214". */
export function pageLabelFor(page: number, labels: string[] | null | undefined): string | null {
    const label = labels?.[page - 1];
    return label && label !== String(page) ? label : null;
}
