import { describe, expect, it } from 'vitest';
import { CONTEXT_CHARS, contextAround, findTextRange } from '../text';

describe('contextAround', () => {
    const before = 'a'.repeat(150);
    const after = 'z'.repeat(150);
    const text = `${before} the quoted words\nacross a line ${after}`;
    const start = text.indexOf('the quoted');
    const end = text.indexOf(' z') ;

    it('returns the quote with its whitespace collapsed', () => {
        expect(contextAround(text, start, end).quote).toBe('the quoted words across a line');
    });

    it('keeps about a hundred characters on each side', () => {
        const { prefix, suffix } = contextAround(text, start, end);
        expect(prefix).toBe('a'.repeat(CONTEXT_CHARS - 1));
        expect(suffix).toBe('z'.repeat(CONTEXT_CHARS - 1));
    });

    it('gives empty context at the edges of the page', () => {
        const ctx = contextAround('only this', 0, 9);
        expect(ctx).toEqual({ quote: 'only this', prefix: '', suffix: '' });
    });

    it('accepts offsets in either order and clamps them', () => {
        expect(contextAround('hello world', 20, 6).quote).toBe('world');
    });
});

describe('findTextRange', () => {
    const page = 'Chapter 2\nThe kernel schedules  threads on CPUs.\nEach run-\nqueue is per CPU, and the ﬁrst thread wins.';

    it('finds a passage whatever the line breaks and spacing', () => {
        const found = findTextRange(page, 'the kernel schedules threads on CPUs. Each run- queue');
        expect(found).not.toBeNull();
        expect(page.slice(found!.start, found!.end)).toBe('The kernel schedules  threads on CPUs.\nEach run-\nqueue');
    });

    it('matches ligatures against their letters', () => {
        const found = findTextRange(page, 'and the first thread wins');
        expect(page.slice(found!.start, found!.end)).toBe('and the ﬁrst thread wins');
    });

    it('falls back to the start of a long excerpt that runs past the page', () => {
        const found = findTextRange(page, 'queue is per CPU, and the first thread wins. Next page text that is not here at all, nowhere.');
        expect(found).not.toBeNull();
        expect(page.slice(found!.start).startsWith('queue is per CPU')).toBe(true);
    });

    it('searches the longest piece of an excerpt cut with ellipses', () => {
        const found = findTextRange(page, '… threads on CPUs. Each run-queue is per CPU …');
        expect(page.slice(found!.start, found!.end)).toContain('threads on CPUs');
    });

    it('returns null when the text is not on the page', () => {
        expect(findTextRange(page, 'nothing like this sentence appears')).toBeNull();
        expect(findTextRange(page, '   ')).toBeNull();
    });
});
