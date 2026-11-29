import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Highlighter, MessagesSquare, NotebookPen } from "lucide-react";
import type { BookHighlight, HighlightColor } from "@beyou/types/notebook/book";
import { HIGHLIGHT_COLORS } from "@beyou/types/notebook/book";
import { shortQuote } from "@beyou/state/notebook/bookReader";

export type BookTab = "chat" | "notes" | "highlights";

const TABS: { id: BookTab; label: string; Icon: typeof MessagesSquare }[] = [
    { id: "chat", label: "NotebookBookTabChat", Icon: MessagesSquare },
    { id: "notes", label: "NotebookBookTabNotes", Icon: NotebookPen },
    { id: "highlights", label: "NotebookBookTabHighlights", Icon: Highlighter },
];

/** The tabs over the column beside the book: the room's chat, the page's notes, the book's highlights. */
export function BookSideTabs({ tab, onTab, highlightCount }: { tab: BookTab; onTab: (tab: BookTab) => void; highlightCount: number }) {
    const { t } = useTranslation();
    return (
        <div role="tablist" aria-label={t("NotebookBookTabs")} className="flex shrink-0 gap-0.5 rounded-control bg-surface-2 p-[3px]">
            {TABS.map(({ id, label, Icon }) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => onTab(id)}
                    data-testid={`book-tab-${id}`}
                    className={`inline-flex h-[30px] flex-1 items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-[13px] font-semibold ${
                        tab === id ? "bg-surface text-text shadow-surface" : "text-text-2 hover:text-text"}`}>
                    <Icon size={14} aria-hidden="true" />
                    {t(label)}
                    {id === "highlights" && highlightCount > 0 && (
                        <span className="font-mono text-[11px] text-text-2">{highlightCount}</span>
                    )}
                </button>
            ))}
        </div>
    );
}

/**
 * Every highlight of the open book, in page order, with its note. A row takes the reader to the
 * passage. The colour chips narrow the list to one colour.
 */
export function HighlightsList({ highlights, onOpen }: { highlights: BookHighlight[]; onOpen: (highlight: BookHighlight) => void }) {
    const { t } = useTranslation();
    const [color, setColor] = useState<HighlightColor | null>(null);
    const shown = color ? highlights.filter((h) => h.color === color) : highlights;

    if (highlights.length === 0) {
        return (
            <p className="rounded-card border border-dashed border-border p-4 text-sm leading-6 text-text-2" data-testid="book-highlights-empty">
                {t("NotebookBookHighlightsEmpty")}
            </p>
        );
    }

    return (
        <section aria-label={t("NotebookBookTabHighlights")} className="flex flex-col gap-3" data-testid="book-highlights">
            <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" aria-pressed={color === null} onClick={() => setColor(null)}
                    className={`h-7 rounded-full px-3 text-xs font-semibold ${color === null ? "bg-accent-soft text-accent" : "text-text-2 hover:bg-surface-2"}`}>
                    {t("NotebookBookHighlightsAll")}
                </button>
                {HIGHLIGHT_COLORS.map((c) => (
                    <button key={c} type="button" aria-pressed={color === c} onClick={() => setColor(color === c ? null : c)}
                        aria-label={t(`NotebookBookColor${c}`)} title={t(`NotebookBookColor${c}`)}
                        className={`flex h-7 w-7 items-center justify-center rounded-full ${color === c ? "ring-2 ring-accent" : "hover:bg-surface-2"}`}>
                        <span className="book-swatch h-3.5 w-3.5 rounded-full" data-color={c} />
                    </button>
                ))}
            </div>
            <ul className="flex flex-col gap-1.5">
                {shown.map((h) => (
                    <li key={h.id}>
                        <button type="button" onClick={() => onOpen(h)} data-testid="book-highlight-row" data-highlight-id={h.id}
                            className="flex w-full items-start gap-2.5 rounded-control border border-border bg-surface p-2.5 text-left hover:border-accent">
                            <span className="book-swatch mt-1 h-2.5 w-2.5 shrink-0 rounded-full" data-color={h.color} />
                            <span className="flex min-w-0 flex-1 flex-col gap-1">
                                <span className="text-[13px] leading-5 text-text">{shortQuote(h.quote, 180)}</span>
                                {h.note && <span className="whitespace-pre-wrap text-xs leading-[18px] text-text-2">{h.note}</span>}
                            </span>
                            <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-text-2">{t("NotebookBookPageShort", { page: h.pageNumber })}</span>
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
}
