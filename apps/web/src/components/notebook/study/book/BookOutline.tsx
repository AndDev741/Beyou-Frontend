import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { currentOutlineIndex, flattenOutline, type OutlineItem } from "@beyou/book-reader";

/**
 * The book's table of contents, from the PDF's own outline, in a rail that folds away. The entry
 * the reader is in is marked, so the rail doubles as "where am I in this book".
 */
export default function BookOutline({ outline, page, folded, onToggle, onJump }: {
    outline: OutlineItem[] | null;
    page: number;
    folded: boolean;
    onToggle: () => void;
    onJump: (page: number) => void;
}) {
    const { t } = useTranslation();
    const flat = useMemo(() => flattenOutline(outline ?? []), [outline]);
    const current = currentOutlineIndex(flat, page);
    const listRef = useRef<HTMLDivElement>(null);

    // Keep the current chapter in sight as the reader moves through a long table of contents.
    useEffect(() => {
        if (current < 0) return;
        listRef.current?.querySelector<HTMLElement>('[aria-current="location"]')?.scrollIntoView?.({ block: "nearest" });
    }, [current, folded]);

    if (folded) {
        return (
            <div className="hidden w-11 shrink-0 flex-col items-center border-r border-border py-2 md:flex">
                <button type="button" onClick={onToggle} aria-label={t("NotebookBookOutlineShow")} title={t("NotebookBookOutlineShow")}
                    data-testid="book-outline-toggle"
                    className="flex h-8 w-8 items-center justify-center rounded-[8px] text-text-2 hover:bg-surface-2 hover:text-text">
                    <PanelLeftOpen size={16} aria-hidden="true" />
                </button>
            </div>
        );
    }

    return (
        <nav aria-label={t("NotebookBookOutline")} data-testid="book-outline"
            className="hidden w-60 shrink-0 flex-col border-r border-border md:flex">
            <div className="flex items-center justify-between gap-2 px-3 py-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-text-2">{t("NotebookBookOutline")}</h3>
                <button type="button" onClick={onToggle} aria-label={t("NotebookBookOutlineHide")} title={t("NotebookBookOutlineHide")}
                    data-testid="book-outline-toggle"
                    className="flex h-7 w-7 items-center justify-center rounded-[8px] text-text-2 hover:bg-surface-2 hover:text-text">
                    <PanelLeftClose size={15} aria-hidden="true" />
                </button>
            </div>
            <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3">
                {outline === null ? null : flat.length === 0 ? (
                    <p className="px-2 text-xs leading-5 text-text-2">{t("NotebookBookOutlineEmpty")}</p>
                ) : (
                    <ul className="flex flex-col">
                        {flat.map((item, i) => (
                            <li key={i}>
                                <button type="button" disabled={item.page == null} onClick={() => item.page && onJump(item.page)}
                                    data-testid="book-outline-item" aria-current={i === current ? "location" : undefined}
                                    style={{ paddingLeft: 8 + Math.min(item.depth, 4) * 12 }}
                                    className={`flex w-full items-baseline gap-2 rounded-[6px] py-1 pr-2 text-left text-[13px] leading-5 disabled:opacity-50 ${
                                        i === current ? "bg-accent-soft font-semibold text-accent" : "text-text hover:bg-surface-2"}`}>
                                    <span className="min-w-0 flex-1">{item.title}</span>
                                    {item.page != null && <span className="shrink-0 font-mono text-[11px] text-text-3">{item.page}</span>}
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </nav>
    );
}
