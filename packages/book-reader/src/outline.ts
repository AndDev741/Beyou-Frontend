import type { FlatOutlineItem, OutlineItem } from './types';

/** The part of a pdf.js outline node this module reads. */
export type RawOutlineNode = {
    title: string;
    dest: string | unknown[] | null;
    items?: RawOutlineNode[];
};

/** Turns a destination (named or explicit) into a 1-based page, or null when it points nowhere. */
export type DestResolver = (dest: string | unknown[]) => Promise<number | null>;

/** Large books carry thousands of entries; past this the rest is dropped rather than slow the open. */
export const MAX_OUTLINE_ITEMS = 3000;

/**
 * The PDF's outline with every destination resolved to a page. Entries whose destination fails to
 * resolve keep their title with `page: null`, so the structure of the table of contents survives.
 */
export async function resolveOutline(nodes: RawOutlineNode[] | null | undefined, resolve: DestResolver): Promise<OutlineItem[]> {
    let budget = MAX_OUTLINE_ITEMS;
    const walk = async (list: RawOutlineNode[]): Promise<OutlineItem[]> => {
        const kept = list.slice(0, Math.max(0, budget));
        budget -= kept.length;
        return Promise.all(kept.map(async (node) => {
            let page: number | null = null;
            if (node.dest) {
                try {
                    page = await resolve(node.dest);
                } catch {
                    page = null;
                }
            }
            return {
                title: (node.title ?? '').replace(/\s+/g, ' ').trim(),
                page,
                children: node.items?.length ? await walk(node.items) : [],
            };
        }));
    };
    return nodes?.length ? walk(nodes) : [];
}

/** The outline as one list in reading order, with the depth to indent each entry by. */
export function flattenOutline(items: OutlineItem[], depth = 0, out: FlatOutlineItem[] = []): FlatOutlineItem[] {
    for (const item of items) {
        out.push({ title: item.title, page: item.page, depth });
        if (item.children.length) flattenOutline(item.children, depth + 1, out);
    }
    return out;
}

/**
 * The outline entry the reader is in: the last entry, in reading order, that starts at or before
 * `page`. Lets a host mark the current chapter in its rail.
 */
export function currentOutlineIndex(flat: FlatOutlineItem[], page: number): number {
    let best = -1;
    let bestPage = -1;
    flat.forEach((item, i) => {
        if (item.page != null && item.page <= page && item.page >= bestPage) {
            best = i;
            bestPage = item.page;
        }
    });
    return best;
}
