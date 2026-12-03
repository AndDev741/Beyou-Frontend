import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { getFriendlyErrorMessage, type ApiErrorPayload } from "@beyou/api/apiError";
import {
    answerSecondBrainQuestion,
    createSecondBrainFact,
    deleteSecondBrainFact,
    deleteSecondBrainNote,
    deleteSecondBrainOldNote,
    discardSecondBrainOldNoteLine,
    editSecondBrainFact,
    editSecondBrainNote,
    getSecondBrain,
    getSecondBrainReviews,
    keepSecondBrainOldNoteLine,
    markSecondBrainReviewSeen,
    refillSecondBrainQuestions,
    refreshSecondBrainInsight,
    setSecondBrainReviewIntention,
    setSecondBrainSource,
    skipSecondBrainQuestion,
    turnOffSecondBrainAi,
    writeSecondBrainReview,
} from "@beyou/api/secondBrain/secondBrainApi";
import { updateNotificationPreferences } from "@beyou/api/notification/notificationPreferences";
import {
    onSecondBrainRefresh,
    secondBrainAnswerLeftNotes,
    secondBrainMemoryWithNote,
    secondBrainMemoryWithoutNote,
    secondBrainOverviewLanded,
    secondBrainPageDefaults,
    secondBrainRefillIsDue,
    secondBrainReviewHistory,
    secondBrainReviewNeedsSeen,
    secondBrainReviewWriteIsDue,
} from "@beyou/state";
import {
    SECOND_BRAIN_REVIEWS_LIMIT,
    type SecondBrainAnswerResult,
    type SecondBrainFactInput,
    type SecondBrainInsight,
    type SecondBrainPage,
    type SecondBrainSource,
    type SecondBrainWeeklyReview,
} from "@beyou/types/secondBrain/secondBrain";
import type { OldNoteKeepOutcome } from "./OldNoteBlock";

export type SecondBrainStatus = "loading" | "ready" | "error";

/**
 * Error keys that mean the page is out of date: the note or the line is already gone, deleted
 * on another device or by the assistant. The page is read again so it shows what is there.
 */
const STALE_KEYS = new Set([
    "SECOND_BRAIN_NOTE_NOT_FOUND",
    "SECOND_BRAIN_OLD_NOTE_LINE_NOT_FOUND",
    // A newer review was written meanwhile, or this one is gone.
    "SECOND_BRAIN_REVIEW_CLOSED",
    "SECOND_BRAIN_REVIEW_NOT_FOUND",
]);

/**
 * When the page last asked the server for more questions. Kept for the browser session so
 * that walking in and out of the page does not turn into a request each time: the route sits
 * in the costly rate tier because it may end in a model call.
 */
const REFILL_STAMP_KEY = "beyou-second-brain-refill";

/** When this browser session last asked, or null if it never did or storage is closed to us. */
function lastRefillAt(): number | null {
    try {
        return Number(sessionStorage.getItem(REFILL_STAMP_KEY)) || null;
    } catch {
        return null;
    }
}

function stampRefill() {
    try {
        sessionStorage.setItem(REFILL_STAMP_KEY, String(Date.now()));
    } catch {
        /* storage unavailable: the page asks again on the next visit, which is harmless */
    }
}

/**
 * When the page last asked the server to write the weekly review, kept the same way and for
 * the same reason. The server goes on saying a review is due for a week whose paragraph keeps
 * failing, and each ask spends a request of the hourly Second Brain budget.
 */
const REVIEW_WRITE_STAMP_KEY = "beyou-second-brain-review-write";

function lastReviewWriteAt(): number | null {
    try {
        return Number(sessionStorage.getItem(REVIEW_WRITE_STAMP_KEY)) || null;
    } catch {
        return null;
    }
}

function stampReviewWrite() {
    try {
        sessionStorage.setItem(REVIEW_WRITE_STAMP_KEY, String(Date.now()));
    } catch {
        /* storage unavailable: the once-a-visit rule still holds, and that is enough here */
    }
}

/**
 * Everything the Second Brain page reads and writes.
 *
 * Page-local state and not a Redux slice: nothing outside this page shows any of it yet. When
 * a second screen needs it (the phone, a dashboard widget) this moves to `@beyou/state`.
 */
export function useSecondBrain() {
    const { t } = useTranslation();
    const [overview, setOverviewState] = useState<SecondBrainPage | null>(null);
    // Counts the writes applied to the page, so a read can tell it was overtaken by one.
    const writes = useRef(0);
    /**
     * Puts a write's result on the page and marks any read still in flight as out of date.
     * Every change to the page goes through here except the page read itself (`load`), which
     * is the one that has to notice.
     */
    const setOverview = useCallback((change: SetStateAction<SecondBrainPage | null>) => {
        writes.current += 1;
        setOverviewState(change);
    }, []);
    const [status, setStatus] = useState<SecondBrainStatus>("loading");
    const [loadError, setLoadError] = useState<ApiErrorPayload | null>(null);
    const [writing, setWriting] = useState(false);
    const [insightError, setInsightError] = useState<ApiErrorPayload | null>(null);
    const [refilling, setRefilling] = useState(false);
    const [pendingSource, setPendingSource] = useState<SecondBrainSource | null>(null);
    const [reviewWriting, setReviewWriting] = useState(false);
    // The earlier reviews, fetched the first time somebody pages back. Null until then.
    const [earlierReviews, setEarlierReviews] = useState<SecondBrainWeeklyReview[] | null>(null);
    const [loadingReviews, setLoadingReviews] = useState(false);
    const [pendingEmailAlerts, setPendingEmailAlerts] = useState(false);

    // At most one automatic refill, one automatic overview and one review write per visit. Refs
    // and not state: React's development double mount would otherwise fire each of them twice.
    const autoRefilled = useRef(false);
    const autoWrote = useRef(false);
    const reviewAsked = useRef(false);
    // The reviews this visit already reported as seen.
    const seenReported = useRef(new Set<string>());
    // One fetch of the earlier reviews, however many times "previous" is pressed while it runs.
    const reviewsRequest = useRef<Promise<SecondBrainWeeklyReview[] | null> | null>(null);
    // Set while an overview write has failed and its error is on screen: what the overview was
    // when that write set off, so a later read can tell that it landed after all.
    const failedWrite = useRef<{ before: SecondBrainInsight | null } | null>(null);
    // The page as last rendered, for a callback that must not wait for its own re-creation.
    const latest = useRef<SecondBrainPage | null>(null);
    latest.current = overview;

    const fail = useCallback(
        (error: ApiErrorPayload) => {
            toast.error(getFriendlyErrorMessage(t, error));
        },
        [t],
    );

    const refill = useCallback(async () => {
        setRefilling(true);
        const response = await refillSecondBrainQuestions(t);
        setRefilling(false);
        stampRefill();
        if (response.error) {
            fail(response.error);
            return;
        }
        const questions = response.success ?? [];
        setOverview((prev) => (prev ? { ...prev, questions } : prev));
    }, [fail, t]);

    const writeInsight = useCallback(async () => {
        setWriting(true);
        setInsightError(null);
        failedWrite.current = null;
        const before = latest.current?.insight ?? null;
        const response = await refreshSecondBrainInsight(t);
        if (response.error || !response.success) {
            // A failed request is not always a failed overview. The server takes up to ninety
            // seconds, and a client or a proxy that gives up first leaves it writing: the
            // overview then exists and the page would say it does not. So the page is read
            // again, quietly, and an overview that landed is shown in place of the error.
            //
            // "Landed" is more than "fresh". When today's overview was already on screen and
            // the person asked for a new one, the read brings the old one back and it is
            // fresh too. Only one written at another moment counts (the shared rule).
            const again = await getSecondBrain(t);
            setWriting(false);
            if (again.success && secondBrainOverviewLanded(before, again.success.insight)) {
                setOverview(secondBrainPageDefaults(again.success));
                return;
            }
            failedWrite.current = { before };
            setInsightError(response.error ?? { message: t("UnexpectedError") });
            return;
        }
        setWriting(false);
        const insight = response.success;
        setOverview((prev) => (prev ? { ...prev, insight } : prev));
    }, [t]);

    /**
     * Has the server write the last closed week's review, and puts it on the page. Called once
     * a visit when the page read says one is due. Nobody pressed anything, so a failure is not
     * shown: the block keeps what it had and the next visit asks again.
     */
    const writeReview = useCallback(async () => {
        setReviewWriting(true);
        // Stamped when the request leaves, whatever comes of it: an attempt that fails or is
        // never answered has spent its request all the same.
        stampReviewWrite();
        const response = await writeSecondBrainReview(t);
        setReviewWriting(false);
        const review = response.success;
        if (!review) return;
        setOverview((prev) => (prev ? { ...prev, review, reviewDue: false } : prev));
    }, [t]);

    /**
     * `quiet` reloads behind what is on screen, for changes that move other blocks. `silent`
     * also keeps a failure to itself, for a reload the person did not cause.
     */
    const load = useCallback(
        async (quiet = false, silent = false) => {
            if (!quiet) setStatus("loading");
            let seen = writes.current;
            let response = await getSecondBrain(t);
            // A write that landed while the read was in flight is newer than the read's answer,
            // which would put back what the write changed: the review without its paragraph,
            // or yesterday's overview. Read again instead.
            while (response.success && writes.current !== seen) {
                seen = writes.current;
                response = await getSecondBrain(t);
            }
            if (response.error || !response.success) {
                if (quiet) {
                    if (response.error && !silent) fail(response.error);
                    return;
                }
                setLoadError(response.error ?? { message: t("UnexpectedError") });
                setStatus("error");
                return;
            }
            const next = secondBrainPageDefaults(response.success);
            setOverviewState(next);
            setLoadError(null);
            setStatus("ready");

            // An overview write failed earlier and its error is still on screen. If this read
            // finds the overview that write was asked for, the error has nothing left to say.
            if (failedWrite.current && secondBrainOverviewLanded(failedWrite.current.before, next.insight)) {
                failedWrite.current = null;
                setInsightError(null);
            }

            if (!autoRefilled.current && secondBrainRefillIsDue(next.questions.length, lastRefillAt(), Date.now())) {
                autoRefilled.current = true;
                void refill();
            }
            // A stale overview is rewritten on the first visit of the day: the page exists to
            // say where the person stands, and yesterday's verdict does not. The server decides
            // what stale means (written before the account's current day), so a second visit
            // the same day finds it fresh and costs nothing.
            //
            // Only an overview that exists. The first one is asked for with a button that sits
            // beside the AI notice, so nothing of a person's goes to the provider because they
            // opened a page out of curiosity.
            if (!autoWrote.current && next.aiAvailable && next.insight.text && next.insight.stale) {
                autoWrote.current = true;
                void writeInsight();
            }
            // The week that just closed gets its review on the first visit after it. The server
            // says when one is due and writes the numbers with or without a model, so this is
            // not gated on the AI. Once a visit, and not within an hour of the last ask: the
            // server keeps saying "due" for a week whose paragraph keeps failing, every quiet
            // read comes through here, and so does every walk back into the page.
            if (secondBrainReviewWriteIsDue(next.reviewDue, reviewAsked.current, lastReviewWriteAt(), Date.now())) {
                reviewAsked.current = true;
                void writeReview();
            }
        },
        [fail, refill, t, writeInsight, writeReview],
    );

    useEffect(() => {
        void load();
    }, [load]);

    // The assistant wrote a profile line or a note while the page was open under the chat.
    useEffect(() => onSecondBrainRefresh(() => void load(true, true)), [load]);

    const answer = useCallback(
        async (id: string, text: string): Promise<SecondBrainAnswerResult | null> => {
            const response = await answerSecondBrainQuestion(id, text, t);
            if (response.error || !response.success) {
                if (response.error) fail(response.error);
                return null;
            }
            const result = response.success;
            setOverview((prev) =>
                prev
                    ? {
                          ...prev,
                          questions: prev.questions.filter((question) => question.id !== id),
                          facts: [...prev.facts, ...result.learned],
                      }
                    : prev,
            );
            // Which category and which thing a note lands under is the server's call, so the
            // page is read again rather than guessing where to put it.
            if (secondBrainAnswerLeftNotes(result)) void load(true);
            return result;
        },
        [fail, load, t],
    );

    const skip = useCallback(
        async (id: string): Promise<boolean> => {
            const response = await skipSecondBrainQuestion(id, t);
            if (response.error) {
                fail(response.error);
                return false;
            }
            setOverview((prev) =>
                prev ? { ...prev, questions: prev.questions.filter((question) => question.id !== id) } : prev,
            );
            return true;
        },
        [fail, t],
    );

    const createFact = useCallback(
        async (input: SecondBrainFactInput): Promise<boolean> => {
            const response = await createSecondBrainFact(input, t);
            if (response.error || !response.success) {
                if (response.error) fail(response.error);
                return false;
            }
            const fact = response.success;
            setOverview((prev) => (prev ? { ...prev, facts: [...prev.facts, fact] } : prev));
            return true;
        },
        [fail, t],
    );

    const editFact = useCallback(
        async (id: string, input: SecondBrainFactInput): Promise<boolean> => {
            const response = await editSecondBrainFact(id, input, t);
            if (response.error || !response.success) {
                if (response.error) fail(response.error);
                return false;
            }
            const fact = response.success;
            setOverview((prev) =>
                prev ? { ...prev, facts: prev.facts.map((item) => (item.id === id ? fact : item)) } : prev,
            );
            return true;
        },
        [fail, t],
    );

    const deleteFact = useCallback(
        async (id: string): Promise<boolean> => {
            const response = await deleteSecondBrainFact(id, t);
            if (response.error) {
                fail(response.error);
                return false;
            }
            setOverview((prev) => (prev ? { ...prev, facts: prev.facts.filter((item) => item.id !== id) } : prev));
            return true;
        },
        [fail, t],
    );

    /** Toasts a failed write, and reads the page again when it failed because the page was stale. */
    const failWrite = useCallback(
        (error: ApiErrorPayload) => {
            fail(error);
            if (error.errorKey && STALE_KEYS.has(error.errorKey)) void load(true);
        },
        [fail, load],
    );

    const editNote = useCallback(
        async (id: string, text: string): Promise<boolean> => {
            const response = await editSecondBrainNote(id, text, t);
            if (response.error || !response.success) {
                if (response.error) failWrite(response.error);
                return false;
            }
            // The server's note, origin included: an edit keeps where the note came from.
            const note = response.success;
            setOverview((prev) => (prev ? { ...prev, memory: secondBrainMemoryWithNote(prev.memory, note) } : prev));
            return true;
        },
        [failWrite, t],
    );

    const deleteNote = useCallback(
        async (id: string): Promise<boolean> => {
            const response = await deleteSecondBrainNote(id, t);
            if (response.error) {
                failWrite(response.error);
                return false;
            }
            setOverview((prev) => (prev ? { ...prev, memory: secondBrainMemoryWithoutNote(prev.memory, id) } : prev));
            return true;
        },
        [failWrite, t],
    );

    const keepOldLine = useCallback(
        async (line: string): Promise<OldNoteKeepOutcome> => {
            const response = await keepSecondBrainOldNoteLine(line, t);
            if (response.error || !response.success) {
                // A full profile is said in the block, next to the button, instead of a toast.
                if (response.error?.errorKey === "SECOND_BRAIN_FACT_LIMIT_REACHED") return "full";
                if (response.error) failWrite(response.error);
                return "error";
            }
            const { lines, fact } = response.success;
            setOverview((prev) =>
                prev ? { ...prev, oldNote: lines, facts: fact ? [...prev.facts, fact] : prev.facts } : prev,
            );
            return "ok";
        },
        [failWrite, t],
    );

    const discardOldLine = useCallback(
        async (line: string): Promise<boolean> => {
            const response = await discardSecondBrainOldNoteLine(line, t);
            if (response.error || !response.success) {
                if (response.error) failWrite(response.error);
                return false;
            }
            const { lines } = response.success;
            setOverview((prev) => (prev ? { ...prev, oldNote: lines } : prev));
            return true;
        },
        [failWrite, t],
    );

    const clearOldNote = useCallback(async (): Promise<boolean> => {
        const response = await deleteSecondBrainOldNote(t);
        if (response.error) {
            fail(response.error);
            return false;
        }
        setOverview((prev) => (prev ? { ...prev, oldNote: [] } : prev));
        return true;
    }, [fail, t]);

    const toggleSource = useCallback(
        async (source: SecondBrainSource, enabled: boolean) => {
            setPendingSource(source);
            const response = await setSecondBrainSource(source, enabled, t);
            setPendingSource(null);
            if (response.error || !response.success) {
                if (response.error) fail(response.error);
                return;
            }
            const sources = response.success;
            setOverview((prev) => (prev ? { ...prev, sources } : prev));
            // A source feeds other blocks (routines feed two of them), so they are read again.
            void load(true);
        },
        [fail, load, t],
    );

    /**
     * Records that a review is on screen. Only the first time counts on the server, and only
     * the first time is sent from here. An earlier week paged to is reported the same way.
     */
    const markReviewSeen = useCallback(
        (review: SecondBrainWeeklyReview) => {
            if (!secondBrainReviewNeedsSeen(review, seenReported.current)) return;
            seenReported.current.add(review.id);
            // Fire and forget. A failure means the briefing or a mail may mention the review
            // once more, which is not worth a toast on a page the person is reading.
            void markSecondBrainReviewSeen(review.id, t);
        },
        [t],
    );

    /** Fetches the earlier reviews the first time they are wanted. Resolves false when it failed. */
    const loadEarlierReviews = useCallback(async (): Promise<boolean> => {
        if (earlierReviews) return true;
        if (!reviewsRequest.current) {
            setLoadingReviews(true);
            reviewsRequest.current = getSecondBrainReviews(SECOND_BRAIN_REVIEWS_LIMIT, t).then((response) => {
                reviewsRequest.current = null;
                setLoadingReviews(false);
                if (response.error || !response.success) {
                    if (response.error) fail(response.error);
                    return null;
                }
                setEarlierReviews(response.success);
                return response.success;
            });
        }
        return (await reviewsRequest.current) !== null;
    }, [earlierReviews, fail, t]);

    const saveIntention = useCallback(
        async (id: string, text: string): Promise<boolean> => {
            const response = await setSecondBrainReviewIntention(id, text, t);
            if (response.error || !response.success) {
                if (response.error) failWrite(response.error);
                return false;
            }
            const review = response.success;
            setOverview((prev) => (prev && prev.review?.id === review.id ? { ...prev, review } : prev));
            return true;
        },
        [failWrite, t],
    );

    /**
     * The email switch. It is a notification preference like the others, so it is saved
     * through that call, and the page shows what the server kept.
     */
    const toggleEmailAlerts = useCallback(
        async (enabled: boolean) => {
            setPendingEmailAlerts(true);
            const response = await updateNotificationPreferences({ secondBrainEmail: enabled });
            setPendingEmailAlerts(false);
            if (response.error) {
                fail(response.error);
                return;
            }
            const emailAlerts = response.data?.secondBrainEmail ?? enabled;
            setOverview((prev) => (prev ? { ...prev, emailAlerts } : prev));
        },
        [fail],
    );

    /**
     * Turns the AI side off: the overview goes and the button for a first one is back. The
     * page is read again because drift questions and the review's "due" both depend on it.
     */
    const turnAiOff = useCallback(async (): Promise<boolean> => {
        const response = await turnOffSecondBrainAi(t);
        if (response.error) {
            fail(response.error);
            return false;
        }
        failedWrite.current = null;
        setInsightError(null);
        setOverview((prev) =>
            prev ? { ...prev, insight: { text: null, verdict: null, generatedAt: null, stale: true } } : prev,
        );
        toast.success(t("SecondBrainAiOffDone"));
        void load(true, true);
        return true;
    }, [fail, load, t]);

    return {
        overview,
        status,
        loadError,
        reload: load,
        writing,
        insightError,
        writeInsight,
        reviewWriting,
        // The page's own review first, then the earlier ones once they are fetched.
        reviews: secondBrainReviewHistory(overview?.review ?? null, earlierReviews),
        earlierReviewsLoaded: earlierReviews !== null,
        loadingReviews,
        loadEarlierReviews,
        markReviewSeen,
        saveIntention,
        pendingEmailAlerts,
        toggleEmailAlerts,
        turnAiOff,
        refilling,
        refill,
        answer,
        skip,
        createFact,
        editFact,
        deleteFact,
        editNote,
        deleteNote,
        keepOldLine,
        discardOldLine,
        clearOldNote,
        pendingSource,
        toggleSource,
    };
}
