import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import type { Citation, Passage } from "@beyou/types/notebook/notebook";
import { getPassage } from "@beyou/api/notebook";
import { useBookOpener } from "./study/book/BookOpenerContext";

/**
 * What a citation points at. A page citation links to the page; a source citation shows the
 * excerpt at once and loads the passage with the text either side of it on request.
 *
 * An inline panel, not a dialog: nothing behind it is blocked, so it is a labelled region. It is
 * still the innermost layer while open, so Escape closes it first. `data-escape-layer` tells the
 * study room, which leaves on Escape, that this press belongs to the panel.
 *
 * Inside the study room a citation of a book the server keeps also opens the book at that page
 * (BookOpenerContext), with the cited text flashed on it.
 */
export default function CitationPanel({ citation, onClose }: { citation: Citation; onClose: () => void }) {
    const { t } = useTranslation();
    const [passage, setPassage] = useState<Passage | null>(null);
    const [loading, setLoading] = useState(false);
    const opener = useBookOpener();
    const bookPage = citation.kind === "SOURCE" && citation.sourceId && citation.pageNumber && opener?.canOpen(citation.sourceId)
        ? citation.pageNumber
        : null;

    useEffect(() => setPassage(null), [citation]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [onClose]);

    const openPassage = async () => {
        if (!citation.sourceId || !citation.chunkId) return;
        setLoading(true);
        const response = await getPassage(citation.sourceId, citation.chunkId, t);
        setLoading(false);
        if (response.success) setPassage(response.success);
    };

    return (
        <div
            role="region"
            aria-label={t("NotebookCitationTitle", { n: citation.n })}
            data-escape-layer=""
            data-testid="citation-panel"
            className="rounded-card border border-border bg-surface p-4 shadow-surface"
        >
            <div className="flex items-start gap-2">
                <span className="rounded-md bg-accent-soft px-1.5 font-mono text-[11px] font-semibold leading-5 text-accent">
                    {citation.n}
                </span>
                <p className="flex-1 text-sm font-semibold text-text">{citation.title}</p>
                <button type="button" onClick={onClose} aria-label={t("Close")} className="rounded-control p-1 text-text-2 hover:bg-surface-2">
                    <X size={16} aria-hidden="true" />
                </button>
            </div>
            {passage ? (
                <div className="mt-3 max-h-72 space-y-2 overflow-y-auto text-sm leading-6 text-text-2">
                    {passage.before && <p className="opacity-70">{passage.before}</p>}
                    <p className="rounded-control bg-accent-soft p-2 text-text">{passage.text}</p>
                    {passage.after && <p className="opacity-70">{passage.after}</p>}
                </div>
            ) : (
                <p className="mt-3 text-sm leading-6 text-text-2">{citation.excerpt}</p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                {bookPage && opener && citation.sourceId && (
                    <button type="button" data-testid="citation-open-book"
                        onClick={() => opener.open({ sourceId: citation.sourceId!, page: bookPage, flashText: passage?.text ?? citation.excerpt })}
                        className="text-sm font-semibold text-accent">
                        {t("NotebookBookOpenAtPage", { page: bookPage })}
                    </button>
                )}
                {citation.kind === "PAGE" && citation.pageId ? (
                    <Link to={`/notebook/${citation.pageId}`} className="text-sm font-semibold text-accent">
                        {t("NotebookCitationOpenPage")}
                    </Link>
                ) : (
                    !passage && (
                        <button type="button" onClick={openPassage} disabled={loading} className="text-sm font-semibold text-accent disabled:opacity-60">
                            {citation.pageNumber
                                ? t("NotebookCitationOpenAtPage", { page: citation.pageNumber })
                                : t("NotebookCitationOpenPassage")}
                        </button>
                    )
                )}
            </div>
        </div>
    );
}
