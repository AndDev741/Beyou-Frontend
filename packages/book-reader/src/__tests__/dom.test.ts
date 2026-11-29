// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildLayerIndex, contextAround, offsetOfPoint } from '../text';

/** A text layer as pdf.js builds it: one span per run, <br> at line ends, marked content nested. */
function layer(): HTMLDivElement {
    const div = document.createElement('div');
    div.className = 'textLayer';
    div.innerHTML = '<span>Virtual memory</span><span> maps pages</span><br>'
        + '<span class="markedContent"><span>to frames in RAM.</span></span><br>'
        + '<span>The TLB caches</span><div class="endOfContent"></div>';
    document.body.append(div);
    return div;
}

describe('text layer index', () => {
    it('reads the spans in order with a newline for each <br>', () => {
        const index = buildLayerIndex(layer());
        expect(index.text).toBe('Virtual memory maps pages\nto frames in RAM.\nThe TLB caches');
        expect(index.entries).toHaveLength(6);
    });

    it('turns a selection inside text nodes into offsets and a quote with context', () => {
        const div = layer();
        const index = buildLayerIndex(div);
        const spans = div.querySelectorAll('span');
        const first = spans[1].firstChild!; // " maps pages"
        const inner = spans[3].firstChild!; // "to frames in RAM."
        const start = offsetOfPoint(index, first, 1);
        const end = offsetOfPoint(index, inner, 9);
        expect(index.text.slice(start, end)).toBe('maps pages\nto frames');
        expect(contextAround(index.text, start, end)).toEqual({
            quote: 'maps pages to frames',
            prefix: 'Virtual memory',
            suffix: 'in RAM. The TLB caches',
        });
    });

    it('resolves element boundary points to the next text', () => {
        const div = layer();
        const index = buildLayerIndex(div);
        // Before the 6th child of the layer (the last span, after the second <br>).
        expect(offsetOfPoint(index, div, 5)).toBe(index.text.indexOf('The TLB'));
        expect(offsetOfPoint(index, div, div.childNodes.length)).toBe(index.text.length);
    });
});
