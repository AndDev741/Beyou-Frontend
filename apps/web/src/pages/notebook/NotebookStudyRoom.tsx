import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useDispatch } from "react-redux";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { ArrowLeft, BookOpen, Columns2, MessagesSquare, NotebookPen, Sparkles } from "lucide-react";
import type { NotebookPage, NotebookSource, StudyRoom, StudySetup as Setup } from "@beyou/types/notebook/notebook";
import type { DiagramSpec } from "@beyou/types/notebook/diagram";
import type { BookHighlight, BookQuickAction, PassageRef } from "@beyou/types/notebook/book";
import { enterNotebookPage } from "@beyou/state";
import { canReadSource, QUICK_ACTION_MESSAGE_KEY } from "@beyou/state/notebook/bookReader";
import type { ApiErrorPayload } from "@beyou/api/apiError";
import { getFriendlyErrorMessage } from "@beyou/api/apiError";
import { appendBookQuote, generateCards, getStudyRoom, saveReadingPage } from "@beyou/api/notebook";
import ErrorNotice from "../../components/ErrorNotice";
import SourcesPanel from "../../components/notebook/study/SourcesPanel";
import ChatPanel from "../../components/notebook/study/ChatPanel";
import StudioPanel from "../../components/notebook/study/StudioPanel";
import StudySetup, { StudySetupBar } from "../../components/notebook/study/StudySetup";
import { PanelRail, ResizeHandle } from "../../components/notebook/study/StudyColumns";
import StudyNotes from "../../components/notebook/study/StudyNotes";
import StudyFocusControl from "../../components/notebook/study/StudyFocusControl";
import type { NotebookEditorHandle } from "../../components/notebook/editor/NotebookEditor";
import { RAIL_WIDTH, STUDY_VIEWS, useStudyLayout, useStudyView, type StudyView } from "../../components/notebook/study/studyLayout";
import { BookOpenerContext, type BookOpener } from "../../components/notebook/study/book/BookOpenerContext";
import { BookSideTabs, HighlightsList, type BookTab } from "../../components/notebook/study/book/BookSidePanels";
import { useBookHighlights } from "../../components/notebook/study/book/useBookHighlights";
import { nextNonce, readBookParams } from "../../components/notebook/study/book/bookLinks";
import type { BookQuote } from "../../components/notebook/study/book/BookView";
import type { ReaderGoTo } from "@beyou/book-reader";

// The reader and pdf.js load only when a book opens.
const BookView = lazy(() => import("../../components/notebook/study/book/BookView"));

const VIEW_ICONS: Record<StudyView, typeof Columns2> = { room: MessagesSquare, split: Columns2, notes: NotebookPen, book: BookOpen };
const VIEW_LABELS: Record<StudyView, string> = {
    room: "NotebookStudyViewRoom",
    split: "NotebookStudyViewSplit",
    notes: "NotebookStudyViewNotes",
    book: "NotebookBookView",
};

/** Debounce before the reading position goes to the server and the URL. */
const READING_SAVE_MS = 3000;

/**
 * The study room for one page: its sources on the left, a conversation grounded in them in the
 * middle, and the studio on the right.
 *
 * Before the first question the middle column is the room's setup (StudySetup): a goal, which
 * notes to read, and sources to add. It comes back with "Edit" on the line above the chat. The
 * source list is held here, so the panel and the setup both see a source the other added.
 *
 * On desktop the side panels can be resized by dragging the bars beside the chat, or folded into
 * thin rails to give the chat the screen (useStudyLayout keeps the choice in this browser).
 *
 * The header switches what the room shows: the room, the page's notes beside the chat, or the
 * notes alone (useStudyView, kept per browser too). Every panel stays mounted across a switch and
 * is only hidden, because each holds what happened since the room opened (the conversation, the
 * studio's outputs); remounting would bring back the room as it was loaded. The notes are the
 * exception: they mount when shown and read the page fresh.
 *
 * On desktop the room is exactly one screen tall and only its columns scroll, each on its own:
 * the header, the sources and the studio stay where they are while a long conversation scrolls,
 * so changing a source or leaving never means scrolling back to the top. Below `lg` the columns
 * stack and the room scrolls as one page, with the header pinned.
 *
 * It covers the app shell like the focus screen does (`fixed inset-0`), because a study session
 * is one thing at a time and the sidebar is a way out of it. Escape leaves for the page, unless a
 * dialog is open: the shared `Modal` closes on Escape too, and one keypress must not do both.
 * Covering the shell also covers the floating timer hub, so the header carries the focus timer
 * itself (StudyFocusControl): start, pause, change the length and stop, in every view.
 *
 * The book view opens a PDF from the sources (one the server kept the file of) in the wide column,
 * with the chat, the notes or the book's highlights beside it. Its state lives in the URL
 * (`?view=book&book=<sourceId>&p=<page>`), so a citation or a quote in the notes links straight to
 * a page. The chat column is the same element in every view, moved to the right and given tabs in
 * this one, so the conversation is never remounted by a switch.
 */
export default function NotebookStudyRoom() {
    const { pageId } = useParams<{ pageId: string }>();
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [room, setRoom] = useState<StudyRoom | null>(null);
    const [error, setError] = useState<ApiErrorPayload | null>(null);
    const [cards, setCards] = useState({ total: 0, due: 0 });
    const [sources, setSources] = useState<NotebookSource[]>([]);
    const [setup, setSetup] = useState<Setup | null>(null);
    const [editingSetup, setEditingSetup] = useState(false);
    const { layout, resize, toggle, reset } = useStudyLayout();
    const { view, setView } = useStudyView();
    const dispatch = useDispatch();
    const [searchParams, setSearchParams] = useSearchParams();

    // --- The book view -------------------------------------------------------------------------
    const urlBook = readBookParams(searchParams);
    const [bookId, setBookId] = useState<string | null>(urlBook.book);
    const [bookGoTo, setBookGoTo] = useState<(ReaderGoTo & { sourceId: string }) | undefined>(
        urlBook.book && urlBook.page ? { sourceId: urlBook.book, page: urlBook.page, nonce: nextNonce() } : undefined
    );
    const [bookTab, setBookTab] = useState<BookTab>("chat");
    const [passage, setPassage] = useState<PassageRef | null>(null);
    const [autoAsk, setAutoAsk] = useState<{ message: string; passage: PassageRef | null; nonce: number } | null>(null);
    // Asking from the book skips the room's first-time setup screen: the question is already there.
    const [askedFromBook, setAskedFromBook] = useState(false);
    const readable = useMemo(() => sources.filter(canReadSource), [sources]);
    const book = readable.find((s) => s.id === bookId) ?? readable[0] ?? null;
    // A book view chosen before (or linked) with nothing readable shows the room instead.
    const shown: StudyView = view === "book" && !book ? "room" : view;
    const bookView = shown === "book" && book !== null;
    const { highlights, create: createHighlight, update: updateHighlight, remove: removeHighlight } = useBookHighlights(bookView ? book.id : null);

    // The URL is read on arrival and whenever a link inside the room changes it (a quote block).
    // Changes this room wrote itself are skipped, or the reader would jump to the page top.
    const wroteSearch = useRef<string | null>(null);
    useEffect(() => {
        const current = searchParams.toString();
        if (current === wroteSearch.current) return;
        const { view: v, book: b, page } = readBookParams(searchParams);
        if (v === "book") setView("book");
        if (b) setBookId(b);
        if (b && page) setBookGoTo({ sourceId: b, page, nonce: nextNonce() });
    }, [searchParams, setView]);

    const writeSearch = useCallback((next: URLSearchParams) => {
        wroteSearch.current = next.toString();
        setSearchParams(next, { replace: true });
    }, [setSearchParams]);

    // Keep the URL in step with the view: book and page while reading, nothing otherwise.
    const readingPage = useRef<number | null>(null);
    const roomLoaded = room !== null;
    useEffect(() => {
        // Before the room loads there are no sources yet, and a linked book would look unreadable.
        if (!roomLoaded) return;
        const next = new URLSearchParams(searchParams);
        if (bookView && book) {
            next.set("view", "book");
            next.set("book", book.id);
            const page = readingPage.current ?? urlBook.page ?? book.readingPage ?? null;
            if (page) next.set("p", String(page));
        } else {
            next.delete("view");
            next.delete("book");
            next.delete("p");
        }
        if (next.toString() !== searchParams.toString()) writeSearch(next);
        // Only a change of view or book rewrites the URL here; the page has its own debounce below.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [bookView, book?.id, roomLoaded]);

    // Where the person is in the book: to the server and the URL a few seconds after they stop.
    const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pendingSave = useRef<{ sourceId: string; page: number } | null>(null);
    const flushReading = useCallback(() => {
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = null;
        const pending = pendingSave.current;
        pendingSave.current = null;
        if (!pending) return;
        void saveReadingPage(pending.sourceId, pending.page, t);
        setSources((current) => current.map((s) => (s.id === pending.sourceId ? { ...s, readingPage: pending.page } : s)));
    }, [t]);
    useEffect(() => () => flushReading(), [flushReading]);

    const onReaderPage = useCallback((page: number) => {
        if (!book) return;
        readingPage.current = page;
        pendingSave.current = { sourceId: book.id, page };
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => {
            flushReading();
            const next = new URLSearchParams(window.location.search);
            if (next.get("book") === book.id && next.get("p") !== String(page)) {
                next.set("p", String(page));
                writeSearch(next);
            }
        }, READING_SAVE_MS);
    }, [book, flushReading, writeSearch]);

    const openBook = useCallback((sourceId: string, page?: number, flashText?: string) => {
        if (bookId && bookId !== sourceId) flushReading();
        readingPage.current = null;
        setBookId(sourceId);
        setView("book");
        setBookGoTo(page ? { sourceId, page, flashText, nonce: nextNonce() } : undefined);
    }, [bookId, flushReading, setView]);

    const bookOpener = useMemo<BookOpener>(() => ({
        canOpen: (sourceId) => !!sourceId && readable.some((s) => s.id === sourceId),
        open: ({ sourceId, page, flashText }) => openBook(sourceId, page, flashText),
    }), [readable, openBook]);

    const pagePath = `/notebook/${pageId ?? ""}`;
    const leave = useCallback(() => navigate(pagePath), [navigate, pagePath]);

    useEffect(() => {
        if (!pageId) return;
        let cancelled = false;
        (async () => {
            const response = await getStudyRoom(pageId, t);
            if (cancelled) return;
            if (response.success) {
                setRoom(response.success);
                setCards({ total: response.success.cardsTotal, due: response.success.cardsDue });
                setSources(response.success.sources);
                setSetup(response.success.setup);
            } else {
                setError(response.error ?? null);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [pageId, t]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            // A modal, or an inline layer such as an open citation, takes this press for itself.
            if (document.querySelector('[role="dialog"], [data-escape-layer]')) return;
            // So does the notes editor: Escape closes its menus, and nobody writing means "leave".
            if ((event.target as Element | null)?.closest?.(".bn-container")) return;
            leave();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [leave]);

    // The page after "Save to page", into the store: open notes merge it in from there.
    const onSavedToPage = useCallback((saved: NotebookPage) => dispatch(enterNotebookPage(saved)), [dispatch]);

    // The notes editor while it is on screen (split or notes view). A diagram saved from the
    // chat goes into it directly; with no editor open the chat appends it on the server.
    const liveNotes = useRef<NotebookEditorHandle | null>(null);
    const insertIntoNotes = useCallback((spec: DiagramSpec) => {
        const editor = liveNotes.current;
        if (!editor) return false;
        editor.appendDiagram(spec);
        return true;
    }, []);

    const onSourceAdded = useCallback((source: NotebookSource) => setSources((current) => [...current, source]), []);

    // --- From the book to the chat, the notes and the cards ------------------------------------
    const askAbout = useCallback((about: PassageRef) => {
        setAskedFromBook(true);
        setPassage(about);
        setBookTab("chat");
    }, []);

    const quickAction = useCallback((action: BookQuickAction, about: PassageRef) => {
        setAskedFromBook(true);
        setBookTab("chat");
        setAutoAsk({ message: t(QUICK_ACTION_MESSAGE_KEY[action]), passage: about, nonce: nextNonce() });
    }, [t]);

    // Into the open notes when the Notes tab shows them (an append on the server would be saved
    // over by their next autosave); otherwise appended on the server and merged through the store.
    const toNotes = useCallback(async (quote: BookQuote) => {
        const editor = liveNotes.current;
        if (editor) {
            editor.appendBookQuote(quote);
            toast.success(t("NotebookBookQuoteAdded"));
            return;
        }
        if (!pageId) return;
        const response = await appendBookQuote(pageId, { sourceId: quote.sourceId, pageNumber: quote.pageNumber, text: quote.text, color: quote.color }, t);
        if (response.success) {
            dispatch(enterNotebookPage(response.success));
            toast.success(t("NotebookBookQuoteAdded"));
        } else {
            toast.error(getFriendlyErrorMessage(t, response.error));
        }
    }, [dispatch, pageId, t]);

    const cardsFromBook = useCallback(async (text: string) => {
        if (!pageId) return;
        const response = await generateCards(pageId, { text, count: 3 }, t);
        if (response.success) {
            toast.success(t("NotebookStudyCardsMade", { count: response.success.length }));
            setCards((current) => ({ total: current.total + response.success!.length, due: current.due + response.success!.length }));
        } else {
            toast.error(getFriendlyErrorMessage(t, response.error));
        }
    }, [pageId, t]);

    const openHighlight = useCallback((highlight: BookHighlight) => {
        setBookGoTo({ sourceId: highlight.sourceId, page: highlight.pageNumber, flashText: highlight.quote, nonce: nextNonce() });
    }, []);

    const openPassage = useCallback((about: PassageRef) => {
        if (bookOpener.canOpen(about.sourceId)) openBook(about.sourceId, about.pageNumber, about.text);
    }, [bookOpener, openBook]);

    // Cards made in the chat or the studio are new, so they are due today.
    const onCardsMade = useCallback(
        (count: number) => setCards((current) => ({ total: current.total + count, due: current.due + count })),
        []
    );

    return (
        <BookOpenerContext.Provider value={bookOpener}>
        <div
            className="fixed inset-0 z-[70] overflow-y-auto bg-bg text-text"
            role="region"
            aria-label={t("NotebookStudyRoom")}
            data-testid="study-room"
        >
            <div className="flex min-h-full flex-col lg:h-full">
                <header className="sticky top-0 z-20 flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 py-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                        <Link
                            to={pagePath}
                            aria-label={t("NotebookStudyBackToPage")}
                            className="flex h-9 w-9 items-center justify-center rounded-control text-text-2 hover:bg-surface-2"
                        >
                            <ArrowLeft size={18} aria-hidden="true" />
                        </Link>
                        <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px] bg-accent-soft text-accent">
                            <Sparkles size={16} aria-hidden="true" />
                        </span>
                        <div className="flex min-w-0 flex-col">
                            <h1 className="truncate text-[15px] font-semibold">
                                {t("NotebookStudyRoom")}
                                {room ? ` · ${room.page.title}` : ""}
                            </h1>
                            {room && room.breadcrumb.length > 0 && (
                                <span className="truncate text-xs text-text-2">
                                    {room.breadcrumb.map((step) => step.title).join(" › ")}
                                </span>
                            )}
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                    {room && <StudyFocusControl page={room.page} />}
                    <div role="group" aria-label={t("NotebookStudyView")} data-testid="study-view-switch"
                        className="flex gap-0.5 rounded-control bg-surface-2 p-[3px]">
                        {STUDY_VIEWS.map((option) => {
                            const Icon = VIEW_ICONS[option];
                            const active = shown === option;
                            // The book view needs a source the reader can open.
                            const unavailable = option === "book" && readable.length === 0;
                            return (
                                <button key={option} type="button" aria-pressed={active} onClick={() => setView(option)}
                                    disabled={unavailable}
                                    aria-label={t(VIEW_LABELS[option])}
                                    title={unavailable ? t("NotebookBookViewUnavailable") : t(VIEW_LABELS[option])}
                                    data-testid={`study-view-${option}`}
                                    className={`inline-flex h-[30px] items-center gap-1.5 rounded-[8px] px-2.5 text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
                                        active ? "bg-surface text-text shadow-surface" : "text-text-2 hover:text-text"}`}>
                                    <Icon size={14} aria-hidden="true" />
                                    <span className="hidden sm:inline">{t(VIEW_LABELS[option])}</span>
                                </button>
                            );
                        })}
                    </div>
                    <Link
                        to={pagePath}
                        className="inline-flex h-9 items-center gap-2 rounded-control border border-border px-3 text-[13px] font-semibold text-text hover:bg-surface-2"
                    >
                        {t("Close")}
                        <kbd className="rounded-[5px] border border-border px-1.5 font-mono text-[11px] text-text-2">Esc</kbd>
                    </Link>
                    </div>
                </header>

                {error && (
                    <div className="p-6">
                        <ErrorNotice error={error} />
                    </div>
                )}

                {!room && !error && (
                    <p className="p-6 text-sm text-text-2" role="status">
                        {t("NotebookStudyLoading")}
                    </p>
                )}

                {room && pageId && setup && (
                    <div
                        className={`flex flex-1 flex-wrap items-stretch gap-4 p-4 lg:min-h-0 lg:flex-nowrap ${shown === "room" || shown === "book" ? "lg:gap-0" : ""}`}
                        style={{
                            "--study-left": `${layout.leftCollapsed ? RAIL_WIDTH : layout.left}px`,
                            "--study-right": `${layout.rightCollapsed ? RAIL_WIDTH : layout.right}px`,
                        } as CSSProperties}
                        data-view={shown}
                    >
                        {bookView && book && (
                            <div data-testid="study-col-book" className="flex h-[78vh] min-w-0 flex-[999_1_460px] flex-col lg:h-auto lg:min-h-0 lg:flex-1">
                                <Suspense fallback={<p className="p-6 text-sm text-text-2" role="status">{t("NotebookBookLoading")}</p>}>
                                    <BookView
                                        key={book.id}
                                        books={readable}
                                        book={book}
                                        onPickBook={(id) => openBook(id)}
                                        initialPage={(urlBook.book === book.id ? urlBook.page : null) ?? book.readingPage ?? 1}
                                        goTo={bookGoTo?.sourceId === book.id ? bookGoTo : undefined}
                                        highlights={highlights}
                                        onCreateHighlight={createHighlight}
                                        onUpdateHighlight={updateHighlight}
                                        onDeleteHighlight={removeHighlight}
                                        onPageChange={onReaderPage}
                                        onAsk={askAbout}
                                        onQuickAction={quickAction}
                                        onToNotes={(quote) => void toNotes(quote)}
                                        onCards={cardsFromBook}
                                    />
                                </Suspense>
                            </div>
                        )}
                        {(shown === "split" || shown === "notes") && (
                            <div data-testid="study-col-notes"
                                className={shown === "split"
                                    ? "flex min-w-0 flex-[999_1_460px] flex-col lg:min-h-0 lg:flex-[1.25_1_0%] lg:overflow-y-auto"
                                    : "flex w-full min-w-0 flex-1 flex-col lg:min-h-0 lg:overflow-y-auto"}>
                                <div className={shown === "notes" ? "mx-auto flex w-full max-w-[920px] flex-col" : "flex flex-col"}>
                                    <StudyNotes pageId={pageId} liveRef={liveNotes} />
                                </div>
                            </div>
                        )}
                        <div className={`flex min-w-0 flex-[1_1_280px] flex-col lg:min-h-0 lg:w-[var(--study-left)] lg:flex-none lg:overflow-y-auto ${shown === "room" ? "" : "hidden"}`}
                            data-testid="study-col-left">
                            <div className={`flex min-w-0 flex-col ${layout.leftCollapsed ? "lg:hidden" : ""}`}>
                                <SourcesPanel pageId={pageId} initialSources={sources} onChange={setSources} discovery={room.discovery}
                                    onCollapse={() => toggle("left")} onRead={(source) => openBook(source.id)} />
                            </div>
                            {layout.leftCollapsed && (
                                <PanelRail side="left" label={t("NotebookStudySources")} expandLabel={t("NotebookStudyExpandSources")}
                                    count={sources.length} onExpand={() => toggle("left")} />
                            )}
                        </div>
                        {shown === "room" && (
                            <ResizeHandle side="left" width={layout.left} label={t("NotebookStudyResizeSources")}
                                onResize={(from, delta) => resize("left", from, delta)} onReset={() => reset("left")} onToggle={() => toggle("left")} />
                        )}
                        {bookView && (
                            <ResizeHandle side="right" width={layout.right} label={t("NotebookBookResizeSide")}
                                onResize={(from, delta) => resize("right", from, delta)} onReset={() => reset("right")} onToggle={() => toggle("right")} />
                        )}
                        {/* The same element in every view, so the conversation survives a switch. In the
                            book view it becomes the column beside the book, with tabs over it. */}
                        <div data-testid="study-col-chat"
                            className={shown === "notes" ? "hidden"
                                : shown === "book" ? "flex min-w-0 flex-[1_1_320px] flex-col gap-3 lg:min-h-0 lg:w-[var(--study-right)] lg:flex-none"
                                : shown === "split" ? "flex min-w-0 flex-[999_1_460px] flex-col lg:min-h-0 lg:flex-[1_1_0%] lg:overflow-y-auto"
                                : "flex min-w-0 flex-[999_1_460px] flex-col lg:min-h-0 lg:flex-1 lg:overflow-y-auto"}>
                            {bookView && <BookSideTabs tab={bookTab} onTab={setBookTab} highlightCount={highlights.length} />}
                            <div className={bookView ? "flex min-h-0 flex-1 flex-col lg:overflow-y-auto" : "contents"}>
                            <div className={bookView && bookTab !== "chat" ? "hidden" : "contents"}>
                            {editingSetup || (!setup.configuredAt && room.messages.length === 0 && !askedFromBook) ? (
                                <StudySetup
                                    pageId={pageId}
                                    setup={setup}
                                    scopes={room.scopes}
                                    sources={sources}
                                    discovery={room.discovery}
                                    onSourceAdded={onSourceAdded}
                                    onSaved={(saved) => {
                                        setSetup(saved);
                                        setEditingSetup(false);
                                    }}
                                    onCancel={setup.configuredAt ? () => setEditingSetup(false) : undefined}
                                />
                            ) : (
                                <>
                                    <StudySetupBar setup={setup} onEdit={() => setEditingSetup(true)} />
                                    <ChatPanel
                                        pageId={pageId}
                                        initialMessages={room.messages}
                                        initialOverview={room.overview}
                                        onCardsMade={onCardsMade}
                                        onSavedToPage={onSavedToPage}
                                        pageTitle={room.page.title}
                                        insertIntoNotes={insertIntoNotes}
                                        passage={passage}
                                        onClearPassage={() => setPassage(null)}
                                        autoAsk={autoAsk}
                                        onOpenPassage={openPassage}
                                    />
                                </>
                            )}
                            </div>
                            {bookView && bookTab === "notes" && <StudyNotes pageId={pageId} liveRef={liveNotes} />}
                            {bookView && bookTab === "highlights" && <HighlightsList highlights={highlights} onOpen={openHighlight} />}
                            </div>
                        </div>
                        {shown === "room" && (
                            <ResizeHandle side="right" width={layout.right} label={t("NotebookStudyResizeStudio")}
                                onResize={(from, delta) => resize("right", from, delta)} onReset={() => reset("right")} onToggle={() => toggle("right")} />
                        )}
                        <div className={`flex min-w-0 flex-[1_1_300px] flex-col lg:min-h-0 lg:w-[var(--study-right)] lg:flex-none lg:overflow-y-auto ${shown === "room" ? "" : "hidden"}`}
                            data-testid="study-col-right">
                            <div className={`flex min-w-0 flex-col ${layout.rightCollapsed ? "lg:hidden" : ""}`}>
                                <StudioPanel
                                    pageId={pageId}
                                    pageTitle={room.page.title}
                                    initialOutputs={room.outputs}
                                    cardsTotal={cards.total}
                                    cardsDue={cards.due}
                                    onCardsMade={onCardsMade}
                                    onCollapse={() => toggle("right")}
                                />
                            </div>
                            {layout.rightCollapsed && (
                                <PanelRail side="right" label={t("NotebookStudyStudio")} expandLabel={t("NotebookStudyExpandStudio")}
                                    onExpand={() => toggle("right")} />
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
        </BookOpenerContext.Provider>
    );
}
