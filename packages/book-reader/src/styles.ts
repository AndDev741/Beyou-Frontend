/**
 * The reader's CSS, injected once per document so a host does not have to import a stylesheet
 * (the phone runs this inside a DOM component, where CSS imports are their own adventure).
 *
 * The text layer rules follow pdf.js's own `pdf_viewer.css` for the TextLayer of this version,
 * written flat (no nesting) for older web views. Nothing in the reader is selectable except the
 * text runs themselves: a press in the gaps, the margins or between pages selects nothing. Colours are CSS variables the host may set:
 * `--book-hl-yellow|green|blue|pink`, `--book-flash`, `--book-selection`, `--book-page-bg`,
 * `--book-reader-muted`. The fallbacks are only there so the package renders on its own.
 */
const CSS = `
.bkr-root { position: relative; isolation: isolate; overflow: auto; box-sizing: border-box; width: 100%; height: 100%; flex: 1 1 auto; align-self: stretch; min-width: 0; min-height: 0; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; outline: none; -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent; }
.bkr-inner { position: relative; margin: 0 auto; }
.bkr-page { position: absolute; background: var(--book-page-bg, white); box-shadow: var(--book-page-shadow, 0 1px 3px rgba(0, 0, 0, 0.18)); direction: ltr; }
.bkr-page canvas { position: absolute; top: 0; left: 0; width: 100%; height: 100%; display: block; }
.bkr-hl-layer { position: absolute; inset: 0; pointer-events: none; z-index: 1; }
.bkr-hl { position: absolute; border-radius: 2px; mix-blend-mode: multiply; background: var(--book-hl-yellow, rgba(250, 204, 21, 0.4)); }
.bkr-hl[data-color="GREEN"] { background: var(--book-hl-green, rgba(74, 222, 128, 0.4)); }
.bkr-hl[data-color="BLUE"] { background: var(--book-hl-blue, rgba(96, 165, 250, 0.4)); }
.bkr-hl[data-color="PINK"] { background: var(--book-hl-pink, rgba(244, 114, 182, 0.4)); }
.bkr-hl-note { position: absolute; width: 8px; height: 8px; margin: -4px 0 0 -4px; border-radius: 50%; background: var(--book-hl-note, rgba(17, 24, 39, 0.7)); box-shadow: 0 0 0 2px var(--book-page-bg, white); }
.bkr-flash-layer { position: absolute; inset: 0; pointer-events: none; z-index: 3; }
.bkr-flash { position: absolute; border-radius: 3px; background: var(--book-flash, rgba(59, 130, 246, 0.35)); animation: bkr-flash 2.4s ease-out forwards; }
.bkr-flash-page { position: absolute; inset: 0; box-shadow: inset 0 0 0 3px var(--book-flash, rgba(59, 130, 246, 0.35)); animation: bkr-flash 2.4s ease-out forwards; }
@keyframes bkr-flash { 0% { opacity: 0; } 12% { opacity: 1; } 70% { opacity: 1; } 100% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .bkr-flash, .bkr-flash-page { animation-timing-function: steps(1, end); } }
.bkr-status { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: var(--book-reader-muted, gray); font-size: 14px; pointer-events: none; }

.bkr-root .textLayer { -webkit-user-select: none; user-select: none; color-scheme: only light; position: absolute; text-align: initial; inset: 0; overflow: clip; opacity: 1; line-height: 1; letter-spacing: normal; word-spacing: normal; -webkit-text-size-adjust: none; text-size-adjust: none; forced-color-adjust: none; transform-origin: 0 0; caret-color: CanvasText; z-index: 2; --min-font-size: 1; --text-scale-factor: calc(var(--total-scale-factor) * var(--min-font-size)); --min-font-size-inv: calc(1 / var(--min-font-size)); }
.bkr-root .textLayer span, .bkr-root .textLayer br { color: transparent; position: absolute; white-space: pre; cursor: text; transform-origin: 0% 0%; -webkit-user-select: text; user-select: text; }
.bkr-root .textLayer > :not(.markedContent), .bkr-root .textLayer .markedContent span:not(.markedContent) { z-index: 1; --font-height: 0; font-size: calc(var(--text-scale-factor) * var(--font-height)); --scale-x: 1; --rotate: 0deg; transform: rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv)); }
.bkr-root .textLayer .markedContent { display: contents; }
.bkr-root .textLayer span[role="img"] { -webkit-user-select: none; user-select: none; cursor: default; }
.bkr-root .textLayer ::selection { background: var(--book-selection, rgba(0, 0, 255, 0.25)); color: transparent; }
.bkr-root .textLayer br::selection { background: transparent; }
.bkr-root .textLayer .endOfContent { display: block; position: absolute; inset: 100% 0 0; z-index: 0; cursor: default; -webkit-user-select: none; user-select: none; }
.bkr-root .textLayer.selecting .endOfContent { top: 0; }
.bkr-root .textLayer[data-main-rotation="90"] { transform: rotate(90deg) translateY(-100%); }
.bkr-root .textLayer[data-main-rotation="180"] { transform: rotate(180deg) translate(-100%, -100%); }
.bkr-root .textLayer[data-main-rotation="270"] { transform: rotate(270deg) translateX(-100%); }
`;

const STYLE_ID = 'beyou-book-reader-styles';

export function ensureStyles(doc: Document): void {
    if (doc.getElementById(STYLE_ID)) return;
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    doc.head.appendChild(style);
}
