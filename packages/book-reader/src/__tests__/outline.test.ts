import { describe, expect, it } from 'vitest';
import { currentOutlineIndex, flattenOutline, resolveOutline, type RawOutlineNode } from '../outline';
import { resolveDestination } from '../pdfjs';

const raw: RawOutlineNode[] = [
    { title: 'Preface', dest: 'pref' },
    {
        title: '1  Introduction',
        dest: [{ num: 10, gen: 0 }, { name: 'XYZ' }],
        items: [
            { title: '1.1 Terms', dest: [4, { name: 'Fit' }] },
            { title: 'Broken link', dest: 'missing' },
        ],
    },
    { title: 'Index', dest: null },
];

const fakeDoc = {
    numPages: 50,
    getDestination: async (id: string) => (id === 'pref' ? [{ num: 3, gen: 0 }] : null),
    getPageIndex: async (ref: { num: number }) => ref.num - 1,
};

describe('resolveOutline', () => {
    it('resolves named and explicit destinations to 1-based pages', async () => {
        const outline = await resolveOutline(raw, (dest) => resolveDestination(fakeDoc, dest));
        expect(outline.map((o) => [o.title, o.page])).toEqual([
            ['Preface', 3],
            ['1 Introduction', 10],
            ['Index', null],
        ]);
        expect(outline[1].children.map((o) => [o.title, o.page])).toEqual([
            ['1.1 Terms', 5],
            ['Broken link', null],
        ]);
    });

    it('keeps the entry when its destination throws', async () => {
        const outline = await resolveOutline([{ title: 'x', dest: 'boom' }], async () => {
            throw new Error('bad ref');
        });
        expect(outline).toEqual([{ title: 'x', page: null, children: [] }]);
    });

    it('handles a PDF without an outline', async () => {
        expect(await resolveOutline(null, async () => 1)).toEqual([]);
    });
});

describe('resolveDestination', () => {
    it('refuses pages outside the document', async () => {
        expect(await resolveDestination(fakeDoc, [99, { name: 'Fit' }])).toBeNull();
        expect(await resolveDestination(fakeDoc, [])).toBeNull();
    });
});

describe('flattenOutline', () => {
    it('lists entries in reading order with their depth', async () => {
        const outline = await resolveOutline(raw, (dest) => resolveDestination(fakeDoc, dest));
        expect(flattenOutline(outline)).toEqual([
            { title: 'Preface', page: 3, depth: 0 },
            { title: '1 Introduction', page: 10, depth: 0 },
            { title: '1.1 Terms', page: 5, depth: 1 },
            { title: 'Broken link', page: null, depth: 1 },
            { title: 'Index', page: null, depth: 0 },
        ]);
    });

    it('finds the entry the reader is in', () => {
        const flat = [
            { title: 'A', page: 1, depth: 0 },
            { title: 'B', page: 10, depth: 0 },
            { title: 'B.1', page: 12, depth: 1 },
            { title: 'C', page: 30, depth: 0 },
        ];
        expect(currentOutlineIndex(flat, 11)).toBe(1);
        expect(currentOutlineIndex(flat, 12)).toBe(2);
        expect(currentOutlineIndex(flat, 40)).toBe(3);
        expect(currentOutlineIndex([{ title: 'late', page: 5, depth: 0 }], 2)).toBe(-1);
    });
});
