import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { useDispatch, useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { Archive, ArchiveRestore, Flame, Layers, NotebookPen, Plus, Repeat, Sparkles, Timer, Trash2, Trophy, Workflow } from "lucide-react";
import type { RootState } from "@beyou/state/rootReducer";
import { enterNotebookHome, progressShare } from "@beyou/state";
import { canStartNotebookFocus } from "@beyou/state/focus/notebookFocus";
import { archivedTopics, homeIsEmpty, topicArchiveError } from "@beyou/state/notebook/topicArchive";
import { deleteRoadmapDraft, getNotebookHome, listRoadmapDrafts, setTopicArchived } from "@beyou/api/notebook";
import type { ApiErrorPayload } from "@beyou/api/apiError";
import type { ArchivedTopic, RoadmapDraftSummary, TopicSummary } from "@beyou/types/notebook/notebook";
import PageHeader from "../../ui/PageHeader";
import EmptyState from "../../components/EmptyState";
import ErrorNotice from "../../components/ErrorNotice";
import MiniRoadmap from "../../components/notebook/MiniRoadmap";
import NewTopicModal from "../../components/notebook/NewTopicModal";
import AiTopicDialog from "../../components/notebook/AiTopicDialog";
import { AiWaitingLine } from "../../components/notebook/aiWaiting";
import NotebookIcon from "../../components/notebook/NotebookIcon";
import Modal from "../../components/modals/Modal";
import { useNotebookFocus } from "../../components/notebook/useNotebookFocus";
import StudyTodayCard from "../../components/notebook/cycles/StudyTodayCard";

/** How often the home re-reads its drafts while one is still being written. */
const DRAFTS_POLL_MS = 4000;

/**
 * The notebook's front page: today's study cycle slice, what to continue, what to review, the
 * roadmap drafts waiting for a decision, and every topic with its roadmap in miniature.
 *
 * Archived topics sit at the bottom in a list of their own, closed by default; the server already
 * leaves them out of the topics, the counts and the general review.
 */
export default function NotebookHome() {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const home = useSelector((state: RootState) => state.notebook.home);
    const [error, setError] = useState<ApiErrorPayload | null>(null);
    const [creating, setCreating] = useState(false);
    const [aiOpen, setAiOpen] = useState(false);
    const [aiDraftId, setAiDraftId] = useState<string | null>(null);
    const [drafts, setDrafts] = useState<RoadmapDraftSummary[]>([]);
    const [deleting, setDeleting] = useState<RoadmapDraftSummary | null>(null);
    const { start, timer } = useNotebookFocus();
    // One pomodoro in the app: a cycle running or paused anywhere keeps this one from starting.
    const focusBusy = !canStartNotebookFocus(timer, Date.now());

    const loadDrafts = useCallback(() => {
        void listRoadmapDrafts(t).then((response) => {
            if (response.success) setDrafts(response.success);
        });
    }, [t]);

    useEffect(() => {
        loadDrafts();
    }, [loadDrafts]);

    // A draft the model is still writing turns into "Ready to review" on its own. The open dialog
    // polls its own draft, so the home waits while it is open.
    const anyDrafting = drafts.some((d) => d.status === "DRAFTING");
    useEffect(() => {
        if (!anyDrafting || aiOpen) return;
        const timer = window.setInterval(loadDrafts, DRAFTS_POLL_MS);
        return () => window.clearInterval(timer);
    }, [anyDrafting, aiOpen, loadDrafts]);

    const openAi = (draftId: string | null) => {
        setAiDraftId(draftId);
        setAiOpen(true);
    };

    const closeAi = () => {
        setAiOpen(false);
        setAiDraftId(null);
        loadDrafts();
    };

    const deleteDraft = async () => {
        if (!deleting) return;
        const response = await deleteRoadmapDraft(deleting.id, t);
        setDeleting(null);
        if (response.error) setError(response.error);
        loadDrafts();
    };

    const loadHome = useCallback(() => {
        void getNotebookHome(t).then((response) => {
            if (response.success) dispatch(enterNotebookHome(response.success));
            else setError(response.error ?? null);
        });
    }, [t, dispatch]);

    useEffect(() => {
        loadHome();
    }, [loadHome]);

    const unarchive = async (topic: ArchivedTopic) => {
        const response = await setTopicArchived(topic.id, false, t);
        if (response.error) {
            toast.error(topicArchiveError(response.error, t));
            return;
        }
        toast.success(t("NotebookTopicUnarchivedToast"));
        loadHome();
    };

    const totals = (home?.topics ?? []).reduce(
        (acc, topic) => ({ done: acc.done + topic.progress.done, total: acc.total + topic.progress.total }),
        { done: 0, total: 0 }
    );
    const continuing = home?.continueStudying;

    return (
        <div className="min-h-[calc(100vh-5rem)] w-full bg-bg px-4 py-6 text-text lg:min-h-[calc(100vh-6rem)] lg:px-7" data-testid="notebook-home">
            <PageHeader
                title={t("Notebook")}
                subtitle={home ? t("NotebookHomeSubtitle", {
                    topics: home.topics.length, done: totals.done, total: totals.total, due: home.review.due,
                }) : undefined}
                action={
                    <div className="flex flex-wrap gap-2">
                        <Link to="/notebook/cycles" data-testid="notebook-cycles"
                            className="inline-flex h-10 items-center gap-2 rounded-control border border-border bg-surface px-3.5 text-sm font-semibold text-text hover:bg-surface-2">
                            <Repeat size={16} aria-hidden="true" />{t("StudyCyclesLink")}
                        </Link>
                        <button type="button" onClick={() => openAi(null)} data-testid="notebook-create-ai"
                            className="inline-flex h-10 items-center gap-2 rounded-control bg-accent-soft px-4 text-sm font-semibold text-accent">
                            <Sparkles size={16} aria-hidden="true" />{t("NotebookCreateWithAi")}
                        </button>
                        <button type="button" onClick={() => setCreating(true)} data-testid="notebook-new-topic"
                            className="inline-flex h-10 items-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-on-accent">
                            <Plus size={16} aria-hidden="true" />{t("NotebookNewTopic")}
                        </button>
                    </div>
                }
            />
            <ErrorNotice error={error} />

            {/* The study cycle's slice of the day leads the page: it is what to do now. */}
            <StudyTodayCard topics={home?.topics ?? []} showInvite={(home?.topics.length ?? 0) > 0} />

            {home && (continuing || home.review.due > 0) && (
                <section aria-label={t("NotebookPickUp")} className="grid grid-cols-[repeat(auto-fit,minmax(min(360px,100%),1fr))] gap-4">
                    {continuing && (
                        <div className="flex flex-col gap-3.5 rounded-card border border-border bg-surface p-5" data-testid="notebook-continue">
                            <span className="text-xs font-semibold uppercase tracking-[0.06em] text-text-2">{t("NotebookContinue")}</span>
                            <div className="flex items-center gap-3">
                                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                                    <NotebookIcon icon={continuing.icon} size={22} fallback={<Workflow size={22} aria-hidden="true" />} />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-lg font-semibold tracking-[-0.01em]">{continuing.title}</p>
                                    <p className="text-[13px] text-text-2">
                                        {continuing.studyingTitle
                                            ? t("NotebookContinueStudying", { topic: continuing.topicTitle ?? "", studying: continuing.studyingTitle, done: continuing.progress.done, total: continuing.progress.total })
                                            : t("NotebookContinueIn", { topic: continuing.topicTitle ?? "" })}
                                    </p>
                                </div>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                                <div className="h-full rounded-full bg-accent" style={{ width: `${progressShare(continuing.progress) * 100}%` }} />
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <Link to={`/notebook/${continuing.pageId}`} className="inline-flex h-10 items-center rounded-control bg-accent px-4 text-sm font-semibold text-on-accent">
                                    {t("NotebookOpenPage")}
                                </Link>
                                <button type="button" onClick={() => start({ id: continuing.pageId, title: continuing.title })}
                                    disabled={focusBusy} title={focusBusy ? t("NotebookFocusBusyHint") : undefined}
                                    className="inline-flex h-10 items-center gap-2 rounded-control border border-border bg-surface px-3.5 text-sm font-semibold text-text disabled:cursor-not-allowed disabled:opacity-60">
                                    <Timer size={16} aria-hidden="true" />{t("NotebookFocus25")}
                                </button>
                            </div>
                        </div>
                    )}
                    {home.review.due > 0 && (
                        <div className="flex flex-col gap-3.5 rounded-card border border-border bg-surface p-5" data-testid="notebook-review-card">
                            <div className="flex items-center justify-between gap-3">
                                <span className="text-xs font-semibold uppercase tracking-[0.06em] text-text-2">{t("NotebookReview")}</span>
                                {home.review.streak > 0 && (
                                    <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-flame-soft px-2.5 text-xs font-semibold text-flame">
                                        <Flame size={13} aria-hidden="true" />{t("NotebookReviewStreak", { count: home.review.streak })}
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center gap-3">
                                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-xp-soft text-xp">
                                    <Layers size={22} aria-hidden="true" />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-lg font-semibold tracking-[-0.01em]">{t("NotebookCardsDue", { count: home.review.due })}</p>
                                    {home.review.byTopic.length === 1 && (
                                        <p className="text-[13px] text-text-2">{home.review.byTopic.map((d) => `${d.title} ${d.due}`).join(" · ")}</p>
                                    )}
                                </div>
                            </div>
                            <p className="text-[13px] text-text-2">{t("NotebookReviewExplain")}</p>
                            <div>
                                <Link to="/notebook/review" data-testid="notebook-review-now"
                                    className="inline-flex h-10 items-center rounded-control bg-text px-4 text-sm font-semibold text-surface">
                                    {t("NotebookReviewNow")}
                                </Link>
                            </div>
                            {/* With cards from more than one topic, each topic is its own way in: its
                                queue holds that topic's cards and leaves every other topic's alone. */}
                            {home.review.byTopic.length > 1 && (
                                <div className="flex flex-wrap items-center gap-1.5" data-testid="notebook-review-topics">
                                    <span className="text-[13px] text-text-2">{t("NotebookReviewJustOne")}</span>
                                    {home.review.byTopic.map((d) => (
                                        <Link key={d.topicId} to={`/notebook/review?topic=${d.topicId}`} data-testid="notebook-review-topic-link"
                                            aria-label={t("NotebookReviewTopicLabel", { title: d.title, count: d.due })}
                                            className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-[13px] font-semibold text-text hover:bg-surface-2">
                                            <span className="truncate">{d.title}</span>
                                            <span className="font-mono text-xs text-text-2">{d.due}</span>
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </section>
            )}

            {drafts.length > 0 && (
                <>
                    <h2 className="mb-3 mt-8 text-base font-semibold">{t("NotebookDrafts")}</h2>
                    <section aria-label={t("NotebookDrafts")} data-testid="notebook-drafts"
                        className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-3">
                        {drafts.map((draft) => (
                            <DraftCard key={draft.id} draft={draft} onOpen={() => openAi(draft.id)} onDelete={() => setDeleting(draft)} />
                        ))}
                    </section>
                </>
            )}

            {home && homeIsEmpty(home) ? (
                <div className="mt-6">
                    <EmptyState
                        icon={<NotebookPen size={28} aria-hidden="true" />}
                        title={t("NotebookEmptyTitle")}
                        description={t("NotebookEmptyText")}
                        actionLabel={t("NotebookCreateWithAi")}
                        onAction={() => openAi(null)}
                        secondaryLabel={t("NotebookNewTopic")}
                        onSecondary={() => setCreating(true)}
                    />
                </div>
            ) : (
                home && (
                    <>
                        <h2 className="mb-3 mt-8 text-base font-semibold">{t("NotebookTopics")}</h2>
                        <section aria-label={t("NotebookTopics")} className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-4">
                            {home.topics.map((topic) => <TopicCard key={topic.id} topic={topic} />)}
                            <button type="button" onClick={() => setCreating(true)}
                                className="flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-card border-[1.5px] border-dashed border-border p-4 text-center text-text-2 hover:bg-surface">
                                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-2"><Plus size={20} aria-hidden="true" /></span>
                                <span className="text-[15px] font-semibold text-text">{t("NotebookNewTopic")}</span>
                                <span className="max-w-[220px] text-[13px]">{t("NotebookNewTopicHint")}</span>
                            </button>
                        </section>
                        {archivedTopics(home).length > 0 && (
                            <ArchivedTopics topics={archivedTopics(home)} onUnarchive={(topic) => void unarchive(topic)} />
                        )}
                    </>
                )
            )}

            <NewTopicModal isOpen={creating} onClose={() => setCreating(false)} />
            {aiOpen && <AiTopicDialog isOpen={aiOpen} onClose={closeAi} draftId={aiDraftId} onDraftsChanged={loadDrafts} />}
            <Modal isOpen={deleting !== null} onClose={() => setDeleting(null)} labelledBy="delete-draft-title">
                <div className="flex w-full flex-col gap-3">
                    <h2 id="delete-draft-title" className="text-lg font-semibold text-text">
                        {t("NotebookDraftDeleteTitle", { title: deleting?.title ?? "" })}
                    </h2>
                    <p className="text-sm text-text-2">{t("NotebookDraftDeleteText")}</p>
                    <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => setDeleting(null)} className="rounded-control px-4 py-2 text-sm font-semibold text-text-2 hover:bg-surface-2">{t("Cancel")}</button>
                        <button type="button" onClick={() => void deleteDraft()} data-testid="draft-delete-confirm" className="rounded-control bg-danger px-4 py-2 text-sm font-semibold text-on-accent">{t("Delete")}</button>
                    </div>
                </div>
            </Modal>
        </div>
    );
}

function TopicCard({ topic }: { topic: TopicSummary }) {
    const { t } = useTranslation();
    return (
        <Link to={`/notebook/${topic.id}`} data-testid="topic-card"
            className="flex flex-col gap-3.5 rounded-card border border-border bg-surface p-4 transition-colors hover:border-text-3/60">
            <MiniRoadmap nodes={topic.preview} edges={topic.previewEdges} />
            <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent">
                    <NotebookIcon icon={topic.icon} size={18} fallback={<Layers size={18} aria-hidden="true" />} />
                </span>
                <div className="min-w-0">
                    <p className="text-base font-semibold text-text">{topic.title}</p>
                    {topic.description && <p className="line-clamp-2 text-[13px] leading-[18px] text-text-2">{topic.description}</p>}
                </div>
            </div>
            <div className="flex items-center gap-2.5">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <div className="h-full bg-accent" style={{ width: `${progressShare(topic.progress) * 100}%` }} />
                </div>
                <span className="font-mono text-xs font-semibold text-text-2">{topic.progress.done}/{topic.progress.total}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
                {topic.goal && (
                    <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-accent-soft px-2.5 text-xs font-semibold text-accent">
                        <Trophy size={12} aria-hidden="true" />{topic.goal.name}
                    </span>
                )}
                {topic.cardsDue > 0 && (
                    <span className="inline-flex h-6 items-center rounded-full bg-surface-2 px-2.5 text-xs font-semibold text-text-2">
                        {t("NotebookDueCount", { count: topic.cardsDue })}
                    </span>
                )}
                {topic.sourcesCount > 0 && (
                    <span className="inline-flex h-6 items-center rounded-full bg-surface-2 px-2.5 text-xs font-semibold text-text-2">
                        {t("NotebookSourcesCount", { count: topic.sourcesCount })}
                    </span>
                )}
                {topic.next && (
                    <span className="inline-flex h-6 items-center rounded-full bg-surface-2 px-2.5 text-xs font-semibold text-text-2">
                        {t("NotebookNextUp", { title: topic.next.title })}
                    </span>
                )}
            </div>
        </Link>
    );
}

/**
 * The archived topics, closed until opened. Each one still opens, still shows its own cards due
 * (reviewed from inside the topic), and comes back to the home with one button.
 */
function ArchivedTopics({ topics, onUnarchive }: { topics: ArchivedTopic[]; onUnarchive: (topic: ArchivedTopic) => void }) {
    const { t } = useTranslation();
    return (
        <details className="group mt-8" data-testid="notebook-archived">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-base font-semibold text-text [&::-webkit-details-marker]:hidden">
                <Archive size={16} aria-hidden="true" className="text-text-2" />
                {t("NotebookArchived")}
                <span className="font-mono text-xs font-semibold text-text-2">{topics.length}</span>
                <span aria-hidden="true" className="text-text-3 transition-transform group-open:rotate-90">›</span>
            </summary>
            <p className="mb-3 mt-1 text-[13px] text-text-2">{t("NotebookArchivedHint")}</p>
            <ul className="flex flex-col gap-2">
                {topics.map((topic) => (
                    <li key={topic.id} className="flex items-center gap-3 rounded-card border border-border bg-surface p-3" data-testid="archived-topic">
                        <Link to={`/notebook/${topic.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-surface-2 text-text-2">
                                <NotebookIcon icon={topic.icon} size={18} fallback={<Layers size={18} aria-hidden="true" />} />
                            </span>
                            <span className="flex min-w-0 flex-col">
                                <span className="truncate text-[15px] font-semibold text-text">{topic.title}</span>
                                <span className="text-[13px] text-text-2">
                                    <span className="font-mono">{topic.progress.done}/{topic.progress.total}</span>
                                    {topic.cardsDue > 0 && <> · {t("NotebookArchivedCardsDue", { count: topic.cardsDue })}</>}
                                </span>
                            </span>
                        </Link>
                        <button type="button" onClick={() => onUnarchive(topic)} data-testid="archived-topic-restore"
                            aria-label={`${t("NotebookUnarchiveTopic")}: ${topic.title}`}
                            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control border border-border px-3 text-sm font-semibold text-text hover:bg-surface-2">
                            <ArchiveRestore size={15} aria-hidden="true" />{t("NotebookUnarchiveTopic")}
                        </button>
                    </li>
                ))}
            </ul>
        </details>
    );
}

/** A roadmap draft waiting for a decision: open it to review and create, or delete it. */
function DraftCard({ draft, onOpen, onDelete }: { draft: RoadmapDraftSummary; onOpen: () => void; onDelete: () => void }) {
    const { t } = useTranslation();
    return (
        <div className="flex items-center gap-2 rounded-card border border-border bg-surface p-3 transition-colors hover:border-text-3/60" data-testid="draft-card">
            <button type="button" onClick={onOpen} data-testid="draft-open" className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent">
                    <Sparkles size={18} aria-hidden="true" />
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-[15px] font-semibold text-text">{draft.title}</span>
                    <span className="text-[13px] text-text-2" data-testid="draft-status">
                        {draft.status === "DRAFTING" ? (
                            <AiWaitingLine label={t("NotebookDraftDrafting")} since={draft.startedAt} slowNote={false} />
                        ) : draft.status === "READY" ? (
                            <span className="font-semibold text-accent">{t("NotebookDraftReady", { count: draft.nodeCount })}</span>
                        ) : (
                            t("NotebookDraftFailed")
                        )}
                    </span>
                </span>
            </button>
            <button type="button" onClick={onDelete} aria-label={t("NotebookDraftDelete", { title: draft.title })} data-testid="draft-delete"
                className="rounded-control p-2 text-text-2 hover:bg-surface-2 hover:text-danger">
                <Trash2 size={16} aria-hidden="true" />
            </button>
        </div>
    );
}
