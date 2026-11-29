import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Search, X } from "lucide-react";
import type { BookSearchHit } from "@beyou/types/notebook/book";
import type { ApiErrorPayload } from "@beyou/api/apiError";
import { searchBook } from "@beyou/api/notebook";
import ErrorNotice from "../../../ErrorNotice";
import { excerptParts, excerptText } from "./bookLinks";

/**
 * Search inside the open book. The server searches the text it read from the book (every page,
 * without downloading the PDF here), and each hit takes the reader to its page with the passage
 * flashed. An escape layer: Escape closes the search, not the room.
 */
export default function BookSearch({ sourceId, onJump, onClose }: {
    sourceId: string;
    onJump: (page: number, text: string) => void;
    onClose: () => void;
}) {
    const { t } = useTranslation();
    const inputRef = useRef<HTMLInputElement>(null);
    const [query, setQuery] = useState("");
    const [hits, setHits] = useState<BookSearchHit[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<ApiErrorPayload | null>(null);
    const [hint, setHint] = useState(false);

    useEffect(() => inputRef.current?.focus(), []);
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [onClose]);

    const run = async () => {
        const q = query.trim();
        if (q.length < 2) {
            setHint(true);
            return;
        }
        setHint(false);
        setBusy(true);
        setError(null);
        const response = await searchBook(sourceId, q.slice(0, 200), t);
        setBusy(false);
        if (response.success) setHits(response.success);
        else setError(response.error ?? null);
    };

    return (
        <div role="search" data-escape-layer="" data-testid="book-search"
            className="absolute right-2 top-full z-30 mt-1.5 flex max-h-[min(70vh,560px)] w-[min(420px,calc(100%-16px))] flex-col gap-2 rounded-card border border-border bg-surface p-2.5 shadow-surface">
            <form className="flex items-center gap-2" onSubmit={(event) => { event.preventDefault(); void run(); }}>
                <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-control border border-border bg-bg px-2.5 focus-within:border-accent">
                    <Search size={15} aria-hidden="true" className="shrink-0 text-text-2" />
                    <span className="sr-only">{t("NotebookBookSearch")}</span>
                    <input ref={inputRef} value={query} maxLength={200} onChange={(event) => setQuery(event.target.value)}
                        placeholder={t("NotebookBookSearchPlaceholder")} data-testid="book-search-input"
                        className="min-w-0 flex-1 bg-transparent text-sm text-text outline-none placeholder:text-text-3" />
                </label>
                <button type="submit" disabled={busy} data-testid="book-search-submit"
                    className="h-9 rounded-control bg-accent px-3 text-[13px] font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-60">
                    {busy ? t("NotebookStudyWorking") : t("NotebookBookSearchGo")}
                </button>
                <button type="button" onClick={onClose} aria-label={t("Close")}
                    className="flex h-9 w-9 items-center justify-center rounded-control text-text-2 hover:bg-surface-2">
                    <X size={16} aria-hidden="true" />
                </button>
            </form>
            {hint && <p className="px-1 text-xs text-text-2">{t("NotebookBookSearchShort")}</p>}
            <ErrorNotice error={error} canReport={false} />
            {hits && hits.length === 0 && <p className="px-1 py-2 text-sm text-text-2">{t("NotebookBookSearchNone")}</p>}
            {hits && hits.length > 0 && (
                <ul className="flex min-h-0 flex-col gap-1 overflow-y-auto">
                    {hits.map((hit) => (
                        <li key={hit.chunkId}>
                            <button type="button" data-testid="book-search-result" onClick={() => onJump(hit.pageNumber, excerptText(hit.excerpt))}
                                className="flex w-full flex-col gap-0.5 rounded-control p-2 text-left hover:bg-surface-2">
                                <span className="text-[11px] font-semibold text-accent">{t("NotebookBookPageShort", { page: hit.pageNumber })}</span>
                                <span className="text-[13px] leading-5 text-text-2">
                                    {excerptParts(hit.excerpt).map((part, i) =>
                                        part.match ? <mark key={i} className="rounded-[3px] bg-accent-soft text-text">{part.text}</mark> : <span key={i}>{part.text}</span>
                                    )}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
