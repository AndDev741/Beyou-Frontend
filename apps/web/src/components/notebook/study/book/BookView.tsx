import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, Maximize, Minus, Plus, RotateCw, Search, Timer } from "lucide-react";
import workerSrc from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import {
    BookReader, clampScale,
    type OutlineItem, type ReaderErrorCode, type ReaderGoTo, type ReaderSelection, type ReaderZoom, type ViewportRect,
} from "@beyou/book-reader";
import type { BookHighlight, BookQuickAction, CreateHighlightRequest, HighlightColor, PassageRef, UpdateHighlightRequest } from "@beyou/types/notebook/book";
import type { NotebookSource } from "@beyou/types/notebook/notebook";
import type { ApiErrorPayload } from "@beyou/api/apiError";
import { getBookFileUrl } from "@beyou/api/notebook";
import { cleanQuote, pageLabelFor } from "@beyou/state/notebook/bookReader";
import { canStartNotebookFocus } from "@beyou/state/focus/notebookFocus";
import ErrorNotice from "../../../ErrorNotice";
import { resolvePhotoUrl } from "../../../../services/photoUrl";
import { useNotebookFocus } from "../../useNotebookFocus";
import { bookCacheKey, cacheBook, readCachedBook } from "./bookCache";
import { nextNonce } from "./bookLinks";
import BookOutline from "./BookOutline";
import BookSearch from "./BookSearch";
import { HighlightPopover, SelectionToolbar } from "./BookPopovers";

export type BookQuote = { sourceId: string; pageNumber: number; text: string; color?: HighlightColor; bookTitle: string };

type Props = {
    pageId: string;
    pageTitle: string;
    /** Every book the room can read, for the picker. */
    books: NotebookSource[];
    book: NotebookSource;
    onPickBook: (sourceId: string) => void;
    initialPage: number;
    /** A jump asked for from outside the reader (a citation, a highlight in the list). */
    goTo?: ReaderGoTo;
    highlights: BookHighlight[];
    onCreateHighlight: (request: CreateHighlightRequest) => Promise<BookHighlight | null>;
    onUpdateHighlight: (id: string, request: UpdateHighlightRequest) => Promise<boolean>;
    onDeleteHighlight: (id: string) => Promise<boolean>;
    onPageChange: (page: number) => void;
    onAsk: (passage: PassageRef) => void;
    onQuickAction: (action: BookQuickAction, passage: PassageRef) => void;
    onToNotes: (quote: BookQuote) => void;
    onCards: (text: string) => Promise<void>;
};

const OUTLINE_KEY = "beyou.notebook.bookOutlineFolded";

const readFolded = () => {
    try {
        return window.localStorage.getItem(OUTLINE_KEY) === "1";
    } catch {
        return false;
    }
};

const clearSelection = () => window.getSelection()?.removeAllRanges();

/**
 * The book view of the study room: the PDF in the wide column with a toolbar over it and the
 * book's contents in a rail beside it. The reader itself is @beyou/book-reader; this wires it to
 * the app: the signed file link (or the copy this browser cached), highlights, the selection bar,
 * search, zoom, the page box and a pomodoro on the room's page.
 *
 * Loaded lazily with pdf.js, so the rest of the app never pays for either.
 */
export default function BookView(props: Props) {
    const { pageId, pageTitle, books, book, onPickBook, initialPage, highlights } = props;
    const { t } = useTranslation();
    const { start: startFocus, timer } = useNotebookFocus();

    const [file, setFile] = useState<{ url: string; cached: boolean } | null>(null);
    const [fileError, setFileError] = useState<ApiErrorPayload | null>(null);
    const [readerError, setReaderError] = useState<ReaderErrorCode | null>(null);
    const [reload, setReload] = useState(0);
    const [progress, setProgress] = useState<number | null>(null);

    const [page, setPage] = useState(initialPage);
    const [pageInput, setPageInput] = useState(String(initialPage));
    const [pageCount, setPageCount] = useState(book.pageCount ?? 0);
    const [labels, setLabels] = useState<string[] | null>(null);
    const [outline, setOutline] = useState<OutlineItem[] | null>(null);
    const [folded, setFolded] = useState(readFolded);
    const [zoom, setZoom] = useState<ReaderZoom>("fit-width");
    const [scale, setScale] = useState(1);
    const [searching, setSearching] = useState(false);
    const [localGoTo, setLocalGoTo] = useState<ReaderGoTo | undefined>();
    const [selection, setSelection] = useState<ReaderSelection | null>(null);
    const [popover, setPopover] = useState<{ id: string; anchor: ViewportRect; focusNote: boolean } | null>(null);
    const [cardsBusy, setCardsBusy] = useState(false);

    // The file: this browser's copy when it has the same bytes, else a signed link the reader streams.
    const cacheKey = bookCacheKey(book);
    useEffect(() => {
        let alive = true;
        let objectUrl: string | null = null;
        setFile(null);
        setFileError(null);
        setReaderError(null);
        (async () => {
            if (cacheKey) {
                const blob = await readCachedBook(cacheKey);
                if (!alive) return;
                if (blob) {
                    objectUrl = URL.createObjectURL(blob);
                    setFile({ url: objectUrl, cached: true });
                    return;
                }
            }
            const response = await getBookFileUrl(book.id, t);
            if (!alive) return;
            if (response.success) setFile({ url: resolvePhotoUrl(response.success.url), cached: false });
            else setFileError(response.error ?? null);
        })();
        return () => {
            alive = false;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
        // `t` changes with the language only; a new link is not needed for that.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [book.id, cacheKey, reload]);

    const fileRef = useRef(file);
    fileRef.current = file;
    const onFileLoaded = useCallback((data: Uint8Array) => {
        setProgress(null);
        if (cacheKey && fileRef.current && !fileRef.current.cached) void cacheBook(cacheKey, data);
    }, [cacheKey]);

    const goTo = useMemo(() => {
        if (!props.goTo) return localGoTo;
        if (!localGoTo) return props.goTo;
        return props.goTo.nonce > localGoTo.nonce ? props.goTo : localGoTo;
    }, [props.goTo, localGoTo]);

    const jump = useCallback((target: number, flashText?: string) => {
        setLocalGoTo({ page: target, flashText, nonce: nextNonce() });
    }, []);

    const readerHighlights = useMemo(
        () => highlights.map((h) => ({ id: h.id, pageNumber: h.pageNumber, rects: h.rects, color: h.color, hasNote: !!h.note })),
        [highlights]
    );

    const readerLabels = useMemo(() => ({
        loading: t("NotebookBookLoading"),
        page: (n: number) => t("NotebookBookPageAria", { page: n }),
    }), [t]);

    const onPageChange = props.onPageChange;
    const handlePage = useCallback((next: number) => {
        setPage(next);
        setPageInput(String(next));
        setPopover(null);
        onPageChange(next);
    }, [onPageChange]);

    const passageOf = (pageNumber: number, text: string): PassageRef => ({
        sourceId: book.id,
        sourceTitle: book.title,
        pageNumber,
        text: cleanQuote(text),
    });

    // --- Selection bar -------------------------------------------------------------------------
    const finishSelection = () => {
        clearSelection();
        setSelection(null);
    };

    const highlightSelection = async (color: HighlightColor, openNote: boolean) => {
        if (!selection) return;
        const sel = selection;
        finishSelection();
        const made = await props.onCreateHighlight({
            pageNumber: sel.pageNumber,
            rects: sel.rects,
            quote: cleanQuote(sel.quote),
            prefix: sel.prefix ? sel.prefix.slice(0, 200) : undefined,
            suffix: sel.suffix ? sel.suffix.slice(0, 200) : undefined,
            color,
        });
        if (made && openNote) setPopover({ id: made.id, anchor: sel.anchor, focusNote: true });
    };

    const selectionActions = selection ? {
        onColor: (color: HighlightColor) => void highlightSelection(color, false),
        onNote: () => void highlightSelection("YELLOW", true),
        onAsk: () => {
            props.onAsk(passageOf(selection.pageNumber, selection.quote));
            finishSelection();
        },
        onQuickAction: (action: BookQuickAction) => {
            props.onQuickAction(action, passageOf(selection.pageNumber, selection.quote));
            finishSelection();
        },
        onToNotes: () => {
            props.onToNotes({ sourceId: book.id, pageNumber: selection.pageNumber, text: cleanQuote(selection.quote), bookTitle: book.title });
            finishSelection();
        },
        onCards: async () => {
            setCardsBusy(true);
            await props.onCards(cleanQuote(selection.quote));
            setCardsBusy(false);
            finishSelection();
        },
        onClose: finishSelection,
    } : null;

    // --- Highlight popover ---------------------------------------------------------------------
    const pressed = popover ? highlights.find((h) => h.id === popover.id) ?? null : null;
    const closePopover = useCallback(() => setPopover(null), []);
    const highlightActions = pressed ? {
        onColor: (color: HighlightColor) => void props.onUpdateHighlight(pressed.id, { color }),
        onSaveNote: (note: string) => props.onUpdateHighlight(pressed.id, { note }),
        onAsk: () => {
            props.onAsk(passageOf(pressed.pageNumber, pressed.quote));
            setPopover(null);
        },
        onToNotes: () => {
            props.onToNotes({ sourceId: book.id, pageNumber: pressed.pageNumber, text: pressed.quote, color: pressed.color, bookTitle: book.title });
            setPopover(null);
        },
        onDelete: () => {
            setPopover(null);
            void props.onDeleteHighlight(pressed.id);
        },
        onClose: closePopover,
    } : null;

    // --- Toolbar -------------------------------------------------------------------------------
    const printed = pageLabelFor(page, labels);
    const submitPage = () => {
        const wanted = Number(pageInput);
        if (Number.isInteger(wanted) && wanted >= 1 && (!pageCount || wanted <= pageCount)) jump(wanted);
        else setPageInput(String(page));
    };
    const toggleFolded = () => {
        setFolded((current) => {
            try {
                window.localStorage.setItem(OUTLINE_KEY, current ? "0" : "1");
            } catch {
                // Storage blocked: the rail stays as chosen until the room closes.
            }
            return !current;
        });
    };
    const timerHere = timer && !timer.finished && timer.notebookPageId === pageId;
    const focusBusy = !canStartNotebookFocus(timer, Date.now());

    const iconButton = "flex h-8 w-8 items-center justify-center rounded-[8px] text-text-2 hover:bg-surface-2 hover:text-text disabled:opacity-50";

    return (
        <section aria-label={book.title} data-testid="book-view"
            className="flex h-full min-h-0 min-w-0 flex-1 overflow-hidden rounded-card border border-border bg-surface">
            <BookOutline outline={outline} page={page} folded={folded} onToggle={toggleFolded} onJump={(p) => jump(p)} />
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <div className="relative flex flex-wrap items-center gap-1.5 border-b border-border px-2.5 py-1.5" data-testid="book-toolbar">
                    <BookOpen size={16} aria-hidden="true" className="ml-1 shrink-0 text-accent" />
                    {books.length > 1 ? (
                        <select value={book.id} onChange={(event) => onPickBook(event.target.value)} aria-label={t("NotebookBookPick")}
                            data-testid="book-picker"
                            className="h-8 min-w-0 max-w-[260px] flex-1 truncate rounded-[8px] border border-border bg-surface px-2 text-[13px] font-semibold text-text">
                            {books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
                        </select>
                    ) : (
                        <h2 className="min-w-0 flex-1 truncate text-[13px] font-semibold text-text" title={book.title} data-testid="book-title">{book.title}</h2>
                    )}
                    {books.length > 1 && <span className="flex-1" />}

                    <form className="flex items-center gap-1 text-[13px] text-text-2" data-testid="book-page-box"
                        onSubmit={(event) => { event.preventDefault(); submitPage(); }}>
                        <label className="sr-only" htmlFor="book-page-input">{t("NotebookBookPageInput")}</label>
                        <input id="book-page-input" value={pageInput} inputMode="numeric" data-testid="book-page-input"
                            onChange={(event) => setPageInput(event.target.value.replace(/\D/g, "").slice(0, 5))}
                            onBlur={submitPage}
                            className="h-8 w-12 rounded-[8px] border border-border bg-bg text-center font-mono text-[13px] text-text outline-none focus:border-accent" />
                        <span className="font-mono">/ {pageCount || "…"}</span>
                        {printed && <span className="text-xs text-text-3" data-testid="book-page-label">({t("NotebookBookPrintedPage", { label: printed })})</span>}
                    </form>

                    <span className="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />
                    <button type="button" className={iconButton} onClick={() => setZoom(clampScale(scale / 1.2))}
                        aria-label={t("NotebookBookZoomOut")} title={t("NotebookBookZoomOut")} data-testid="book-zoom-out">
                        <Minus size={15} aria-hidden="true" />
                    </button>
                    <span className="w-11 text-center font-mono text-xs text-text-2" data-testid="book-zoom-level">{Math.round(scale * 100)}%</span>
                    <button type="button" className={iconButton} onClick={() => setZoom(clampScale(scale * 1.2))}
                        aria-label={t("NotebookBookZoomIn")} title={t("NotebookBookZoomIn")} data-testid="book-zoom-in">
                        <Plus size={15} aria-hidden="true" />
                    </button>
                    <button type="button" className={iconButton} onClick={() => setZoom("fit-width")} aria-pressed={zoom === "fit-width"}
                        aria-label={t("NotebookBookZoomFit")} title={t("NotebookBookZoomFit")} data-testid="book-zoom-fit">
                        <Maximize size={15} aria-hidden="true" />
                    </button>
                    <span className="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />
                    <button type="button" className={iconButton} onClick={() => setSearching((v) => !v)} aria-expanded={searching}
                        aria-label={t("NotebookBookSearch")} title={t("NotebookBookSearch")} data-testid="book-search-toggle">
                        <Search size={15} aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => startFocus({ id: pageId, title: pageTitle })}
                        disabled={!!timerHere || focusBusy} data-testid="book-focus"
                        aria-label={timerHere ? t("NotebookFocusRunning") : t("NotebookFocus25")}
                        title={focusBusy && !timerHere ? t("NotebookFocusBusyHint") : timerHere ? t("NotebookFocusRunning") : t("NotebookFocus25")}
                        className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-accent px-2.5 text-[13px] font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-70">
                        <Timer size={14} aria-hidden="true" />
                        <span className="hidden xl:inline">{timerHere ? t("NotebookFocusRunning") : t("NotebookFocus25")}</span>
                    </button>
                    {searching && (
                        <BookSearch sourceId={book.id} onClose={() => setSearching(false)}
                            onJump={(p, text) => jump(p, text)} />
                    )}
                </div>
                {progress !== null && progress < 1 && (
                    <div className="h-0.5 bg-surface-2" role="progressbar" aria-label={t("NotebookBookLoading")}
                        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
                        <div className="h-full bg-accent transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
                    </div>
                )}

                <div className="relative min-h-0 flex-1 bg-surface-2">
                    {readerError === "NO_TEXT" && (
                        <p className="absolute inset-x-3 top-3 z-10 rounded-control border border-border bg-surface px-3 py-2 text-xs text-text-2 shadow-surface" role="status">
                            {t("NotebookBookNoText")}
                        </p>
                    )}
                    {(fileError || readerError === "LOAD_FAILED") ? (
                        <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center" data-testid="book-load-failed">
                            {fileError ? <ErrorNotice error={fileError} canReport={false} /> : <p className="text-sm text-text-2">{t("NotebookBookLoadFailed")}</p>}
                            <button type="button" onClick={() => setReload((n) => n + 1)}
                                className="inline-flex h-9 items-center gap-1.5 rounded-control border border-border bg-surface px-3 text-[13px] font-semibold text-text hover:bg-surface-2">
                                <RotateCw size={14} aria-hidden="true" />{t("NotebookBookRetry")}
                            </button>
                        </div>
                    ) : file ? (
                        <BookReader
                            key={file.url}
                            fileUrl={file.url}
                            workerSrc={workerSrc}
                            initialPage={initialPage}
                            highlights={readerHighlights}
                            goTo={goTo}
                            zoom={zoom}
                            labels={readerLabels}
                            onDocumentLoaded={(info) => {
                                setPageCount(info.pageCount);
                                setLabels(info.pageLabels);
                                setOutline(info.outline);
                            }}
                            onPageChange={handlePage}
                            onSelection={(next) => {
                                setSelection(next);
                                if (next) setPopover(null);
                            }}
                            onHighlightPress={(id, anchor) => setPopover({ id, anchor, focusNote: false })}
                            onError={setReaderError}
                            onScaleChange={setScale}
                            onLoadProgress={(loaded, total) => setProgress(total > 0 ? loaded / total : null)}
                            onFileLoaded={onFileLoaded}
                        />
                    ) : (
                        <p className="p-6 text-sm text-text-2" role="status">{t("NotebookBookLoading")}</p>
                    )}
                </div>
            </div>

            {selection && selectionActions && !popover && (
                <SelectionToolbar anchor={selection.anchor} cardsBusy={cardsBusy} actions={selectionActions} />
            )}
            {pressed && popover && highlightActions && (
                <HighlightPopover highlight={pressed} anchor={popover.anchor} focusNote={popover.focusNote} actions={highlightActions} />
            )}
        </section>
    );
}
