/**
 * Keeps a drag-selection from jumping across the page.
 *
 * Text layer spans are absolutely positioned with gaps between them. Dragging over a gap puts the
 * selection's focus on the layer itself, and browsers then extend the selection to the start or
 * end of the layer. pdf.js's viewer solves this with an "endOfContent" element that covers the
 * layer while selecting and, on browsers that need it, is moved right after the selection's focus.
 * This is the same technique as pdf.js's TextLayerBuilder, scoped to one reader.
 */
export class SelectionFix {
    private layers = new Map<HTMLElement, HTMLElement>();
    private ac: AbortController | null = null;
    private pointerDown = false;
    private prevRange: Range | null = null;
    private needsMove: boolean | undefined;

    constructor(private readonly doc: Document) {}

    register(layer: HTMLElement): void {
        let end = layer.querySelector<HTMLElement>(':scope > .endOfContent');
        if (!end) {
            end = this.doc.createElement('div');
            end.className = 'endOfContent';
            layer.append(end);
        }
        // pdf.js listens for mousedown only. A long-press on a phone sends no mousedown before the
        // selection starts, so a press in a gap between spans used to select from the top of the
        // page down. pointerdown covers touch too: the end-of-content element is over the gaps by
        // the time the long-press turns into a selection.
        const start = () => layer.classList.add('selecting');
        layer.addEventListener('mousedown', start);
        layer.addEventListener('pointerdown', start);
        this.layers.set(layer, end);
        this.listen();
    }

    unregister(layer: HTMLElement): void {
        this.layers.delete(layer);
        if (this.layers.size === 0) this.dispose();
    }

    dispose(): void {
        this.ac?.abort();
        this.ac = null;
        this.prevRange = null;
    }

    private reset = (end: HTMLElement, layer: HTMLElement) => {
        layer.append(end);
        end.style.width = '';
        end.style.height = '';
        layer.classList.remove('selecting');
    };

    private listen(): void {
        if (this.ac) return;
        this.ac = new AbortController();
        const { signal } = this.ac;
        const doc = this.doc;
        const win = doc.defaultView;
        doc.addEventListener('pointerdown', () => { this.pointerDown = true; }, { signal });
        doc.addEventListener('pointerup', () => {
            this.pointerDown = false;
            this.layers.forEach(this.reset);
        }, { signal });
        win?.addEventListener('blur', () => {
            this.pointerDown = false;
            this.layers.forEach(this.reset);
        }, { signal });
        doc.addEventListener('keyup', () => {
            if (!this.pointerDown) this.layers.forEach(this.reset);
        }, { signal });
        doc.addEventListener('selectionchange', () => this.onSelectionChange(), { signal });
    }

    private onSelectionChange(): void {
        const selection = this.doc.getSelection();
        if (!selection || selection.rangeCount === 0) {
            this.layers.forEach(this.reset);
            return;
        }
        const active = new Set<HTMLElement>();
        for (let i = 0; i < selection.rangeCount; i++) {
            const range = selection.getRangeAt(i);
            if (range.collapsed && !this.pointerDown) continue;
            for (const layer of this.layers.keys()) {
                if (!active.has(layer) && range.intersectsNode(layer)) active.add(layer);
            }
        }
        for (const [layer, end] of this.layers) {
            if (active.has(layer)) layer.classList.add('selecting');
            else this.reset(end, layer);
        }
        if (this.layers.size === 0) return;

        if (this.needsMove === undefined) {
            // Firefox and Chromium 148+ handle the gaps themselves; moving the element there makes it worse.
            const first = this.layers.keys().next().value as HTMLElement;
            const firefox = this.doc.defaultView?.getComputedStyle(first).getPropertyValue('-moz-user-select') === 'none';
            const nav = this.doc.defaultView?.navigator as (Navigator & { userAgentData?: { brands: { brand: string; version: string }[] } }) | undefined;
            const chromium = nav?.userAgentData
                ? nav.userAgentData.brands.find((b) => b.brand === 'Chromium')?.version
                : /\bChrome\/(\d+)\b/.exec(nav?.userAgent ?? '')?.[1];
            this.needsMove = !(firefox || (!!chromium && parseInt(chromium, 10) >= 148));
        }
        if (!this.needsMove) return;

        const range = selection.getRangeAt(0);
        const prev = this.prevRange;
        const modifyStart = !!prev && (
            range.compareBoundaryPoints(Range.END_TO_END, prev) === 0
            || range.compareBoundaryPoints(Range.START_TO_END, prev) === 0
        );
        let anchor: Node | null = modifyStart ? range.startContainer : range.endContainer;
        if (anchor && anchor.nodeType === 3) anchor = anchor.parentNode;
        if (!modifyStart && range.endOffset === 0 && anchor) {
            do {
                while (anchor && !anchor.previousSibling) anchor = anchor.parentNode;
                anchor = anchor?.previousSibling ?? null;
            } while (anchor && !anchor.childNodes.length);
        }
        const element = anchor as HTMLElement | null;
        const layer = element?.parentElement?.closest<HTMLElement>('.textLayer') ?? null;
        const end = layer ? this.layers.get(layer) : undefined;
        if (layer && end && element?.parentElement) {
            end.style.width = layer.style.width;
            end.style.height = layer.style.height;
            element.parentElement.insertBefore(end, modifyStart ? element : element.nextSibling);
        }
        this.prevRange = range.cloneRange();
    }
}
