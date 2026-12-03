import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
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
  updateNotificationPreferences,
  writeSecondBrainReview,
} from '@beyou/api';
import { getFriendlyErrorMessage, type ApiErrorPayload } from '@beyou/api/apiError';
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
} from '@beyou/state';
import type { RefreshReason } from '@beyou/state/sync/autoRefresh';
import {
  SECOND_BRAIN_REVIEWS_LIMIT,
  type SecondBrainAnswerResult,
  type SecondBrainFactInput,
  type SecondBrainInsight,
  type SecondBrainPage,
  type SecondBrainSource,
  type SecondBrainWeeklyReview,
} from '@beyou/types/secondBrain/secondBrain';
import { notify } from '../notify';
import type { OldNoteKeepOutcome } from './OldNoteBlock';

export type SecondBrainStatus = 'loading' | 'ready' | 'error';

/**
 * Error keys that mean the screen is out of date: the note or the line is already gone,
 * deleted on another device or by the assistant. The page is read again so it shows what
 * is there.
 */
const STALE_KEYS = new Set([
  'SECOND_BRAIN_NOTE_NOT_FOUND',
  'SECOND_BRAIN_OLD_NOTE_LINE_NOT_FOUND',
  // A newer review was written meanwhile, or this one is gone.
  'SECOND_BRAIN_REVIEW_CLOSED',
  'SECOND_BRAIN_REVIEW_NOT_FOUND',
]);

/** What the overview block shows before a first overview, and again once the AI side is off. */
const NO_OVERVIEW: SecondBrainInsight = { text: null, verdict: null, generatedAt: null, stale: true };

/**
 * When this app last asked the server for more questions. The web keeps it in
 * sessionStorage; the phone has none, so it lives in the module. It outlasts the screen,
 * which is the point: walking in and out of the page must not turn into a request each
 * time, since the route sits in the costly rate tier and may end in a model call.
 */
let lastRefillAt: number | null = null;

/**
 * When this app last asked the server to write the weekly review, kept the same way and for
 * the same reason. Every return to the screen is a visit here, and the server goes on saying
 * a review is due for a week whose paragraph keeps failing.
 */
let lastReviewWriteAt: number | null = null;

/**
 * `full` is the first read and the retry: it owns the loading and error states.
 * `quiet` reads behind what is on screen after the person changed something, and says so
 * when it fails. `silent` is a refresh nobody asked for, so its failure is not shown.
 */
type ReadMode = 'full' | 'quiet' | 'silent';

/**
 * Everything the Second Brain screen reads and writes. The phone twin of
 * `apps/web/src/components/secondBrain/useSecondBrain.ts`, with the same rules: one read
 * for the page, at most one automatic question refill, one automatic rewrite of an existing
 * overview and one weekly review write per visit (the first overview is only ever asked
 * for), and a source change reads the page again because a source feeds other blocks.
 *
 * Screen-local state and not a Redux slice, like the web: nothing else on the phone shows it.
 */
export function useSecondBrain() {
  const { t } = useTranslation();
  const [overview, setOverview] = useState<SecondBrainPage | null>(null);
  const [status, setStatus] = useState<SecondBrainStatus>('loading');
  const [loadError, setLoadError] = useState<ApiErrorPayload | null>(null);
  const [writing, setWriting] = useState(false);
  const [insightError, setInsightError] = useState<ApiErrorPayload | null>(null);
  const [refilling, setRefilling] = useState(false);
  const [pendingSource, setPendingSource] = useState<SecondBrainSource | null>(null);
  const [reviewWriting, setReviewWriting] = useState(false);
  // The earlier reviews, fetched the first time somebody pages back. Null until then.
  const [earlierReviews, setEarlierReviews] = useState<SecondBrainWeeklyReview[] | null>(null);
  const [loadingReviews, setLoadingReviews] = useState(false);
  // The value the email switch is being saved to, or null when no save is out.
  const [pendingEmailAlerts, setPendingEmailAlerts] = useState<boolean | null>(null);

  // At most one automatic refill, one automatic overview and one review write per visit.
  // Refs and not state, so an effect that runs twice cannot fire any of them twice.
  const autoRefilled = useRef(false);
  const autoWrote = useRef(false);
  const reviewAsked = useRef(false);
  // Each of the three can take a model call's time, and coming back to the screen
  // meanwhile must not start a second one.
  const refillInFlight = useRef(false);
  const writeInFlight = useRef(false);
  const reviewInFlight = useRef(false);
  // The reviews this visit already reported as seen.
  const seenReported = useRef(new Set<string>());
  // One fetch of the earlier reviews, however often "earlier week" is pressed while it runs.
  const reviewsRequest = useRef<Promise<boolean> | null>(null);
  // Set while an overview write has failed and its error is on screen: what the overview
  // was when that write set off, so a later read can tell that it landed after all.
  const failedWrite = useRef<{ before: SecondBrainInsight | null } | null>(null);
  // Counts the writes applied to the page, so a read can tell it was overtaken by one.
  const writes = useRef(0);
  // The page as last rendered, for a callback that must not wait for its own re-creation.
  const latest = useRef<SecondBrainPage | null>(null);
  latest.current = overview;
  // A request still in flight when the screen goes must not start another after it.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const fail = useCallback(
    (error: ApiErrorPayload) => {
      notify.error(getFriendlyErrorMessage(t, error));
    },
    [t],
  );

  /** Puts a write's result on the page and marks any read still in flight as out of date. */
  const apply = useCallback((change: (page: SecondBrainPage) => SecondBrainPage) => {
    writes.current += 1;
    setOverview((prev) => (prev ? change(prev) : prev));
  }, []);

  // `read` and `writeInsight` each need the other: a read may set off the day's rewrite, and
  // a failed rewrite reads the page again. The write reaches the read through this.
  const readAgain = useRef<(mode: ReadMode) => Promise<SecondBrainPage | null>>(async () => null);

  const refill = useCallback(async () => {
    if (refillInFlight.current) return;
    refillInFlight.current = true;
    setRefilling(true);
    const response = await refillSecondBrainQuestions(t);
    refillInFlight.current = false;
    setRefilling(false);
    lastRefillAt = Date.now();
    if (response.error) {
      fail(response.error);
      return;
    }
    const questions = response.success ?? [];
    apply((page) => ({ ...page, questions }));
  }, [apply, fail, t]);

  const writeInsight = useCallback(async () => {
    if (writeInFlight.current) return;
    writeInFlight.current = true;
    setWriting(true);
    setInsightError(null);
    failedWrite.current = null;
    const before = latest.current?.insight ?? null;
    const response = await refreshSecondBrainInsight(t);
    if (response.error || !response.success) {
      // A failed request is not always a failed overview (see `secondBrainOverviewLanded`). This is the
      // report that started it: "Sua vida agora" answered with an error and nothing, while
      // the overview had been written and was there on the next visit. So before any error
      // is shown the page is read again, with the placeholder still up, and an overview
      // that landed is shown in place of the error. Not once the screen is gone: the next
      // visit reads the page anyway.
      const again = alive.current ? await readAgain.current('silent') : null;
      writeInFlight.current = false;
      setWriting(false);
      if (again && secondBrainOverviewLanded(before, again.insight)) return;
      failedWrite.current = { before };
      setInsightError(response.error ?? { message: t('UnexpectedError') });
      return;
    }
    writeInFlight.current = false;
    setWriting(false);
    const insight = response.success;
    apply((page) => ({ ...page, insight }));
  }, [apply, t]);

  /**
   * Has the server write the last closed week's review, and puts it on the page. Called once
   * a visit when the page read says one is due. Nobody pressed anything, so a failure is not
   * shown: the block keeps what it had and the next visit asks again. No review comes back
   * for a week with nothing to say, and that is not a failure either.
   */
  const writeReview = useCallback(async () => {
    if (reviewInFlight.current) return;
    reviewInFlight.current = true;
    setReviewWriting(true);
    // Stamped when the request leaves, whatever comes of it.
    lastReviewWriteAt = Date.now();
    const response = await writeSecondBrainReview(t);
    reviewInFlight.current = false;
    setReviewWriting(false);
    const review = response.success;
    if (!review) return;
    apply((page) => ({ ...page, review, reviewDue: false }));
  }, [apply, t]);

  const read = useCallback(
    async (mode: ReadMode): Promise<SecondBrainPage | null> => {
      if (mode === 'full') setStatus('loading');
      let seen = writes.current;
      let response = await getSecondBrain(t);
      // A write that landed while the read was in flight is newer than the read's answer,
      // which would put back what the write changed. Read again instead.
      while (alive.current && response.success && writes.current !== seen) {
        seen = writes.current;
        response = await getSecondBrain(t);
      }
      if (!alive.current) return null;
      if (response.error || !response.success) {
        if (mode === 'full') {
          setLoadError(response.error ?? { message: t('UnexpectedError') });
          setStatus('error');
        } else if (mode === 'quiet' && response.error) {
          fail(response.error);
        }
        return null;
      }
      const next = secondBrainPageDefaults(response.success);
      setOverview(next);
      setLoadError(null);
      setStatus('ready');

      // An overview write failed earlier and its error is still on screen. If this read
      // finds the overview it was asked for, the error has nothing left to say. On a phone
      // that is the usual order: the connection drops, the server finishes a minute later,
      // and the person comes back to the screen.
      if (failedWrite.current && secondBrainOverviewLanded(failedWrite.current.before, next.insight)) {
        failedWrite.current = null;
        setInsightError(null);
      }

      if (!autoRefilled.current && secondBrainRefillIsDue(next.questions.length, lastRefillAt, Date.now())) {
        autoRefilled.current = true;
        void refill();
      }
      // A stale overview is rewritten on the first visit of the day: the page exists to say
      // where the person stands, and yesterday's verdict does not. The server decides what
      // stale means, so a second visit the same day finds it fresh and costs nothing.
      //
      // Only an overview that exists. The first one is asked for with a button that sits
      // beside the AI notice, so nothing of a person's goes to the provider because they
      // opened a screen out of curiosity.
      if (!autoWrote.current && next.aiAvailable && next.insight.text && next.insight.stale) {
        autoWrote.current = true;
        void writeInsight();
      }
      // The week that just closed gets its review on the first visit after it. The server
      // says when one is due and writes the numbers with or without a model, so this does
      // not wait on the AI. Once a visit, and not within an hour of the last ask: the server
      // keeps saying "due" for a week whose paragraph keeps failing, every quiet read comes
      // through here, and so does every return to the screen.
      if (secondBrainReviewWriteIsDue(next.reviewDue, reviewAsked.current, lastReviewWriteAt, Date.now())) {
        reviewAsked.current = true;
        void writeReview();
      }
      return next;
    },
    [fail, refill, t, writeInsight, writeReview],
  );
  readAgain.current = read;

  /** The first read, and the retry after it failed. */
  const reload = useCallback(async () => {
    await read('full');
  }, [read]);

  /**
   * The screen came back into view, or has been open a while (see `useAutoRefresh`).
   *
   * Coming back counts as a visit. The web opens the page again on every navigation; the
   * phone keeps the screen mounted under whatever was pushed on top, and overnight in the
   * background, so without this the first visit of a day would never get its overview, and
   * the first visit of a week would never get its review. The timer does not count: nobody
   * arrived.
   */
  const refresh = useCallback(
    async (reason: RefreshReason) => {
      if (reason !== 'interval') {
        autoRefilled.current = false;
        autoWrote.current = false;
        reviewAsked.current = false;
      }
      await read('silent');
    },
    [read],
  );

  useEffect(() => {
    void read('full');
  }, [read]);

  // Whether this screen is the one in view. The stack keeps a Second Brain screen mounted
  // under whatever was pushed on top, and every visit through "More" pushes another one, so
  // several can be alive at once.
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
      };
    }, []),
  );

  // The assistant wrote a profile line or a note while the screen was in view under the chat.
  // Nobody asked the screen for anything, so a read that fails says nothing. Only the screen
  // in view reads. A copy buried in the stack would take the event for a visit, with the
  // review write, the overview rewrite and the "seen" mark that come with one, once per
  // buried copy; and it is read anyway when the person comes back to it (see `refresh`).
  useEffect(
    () =>
      onSecondBrainRefresh(() => {
        if (focused.current) void read('silent');
      }),
    [read],
  );

  const answer = useCallback(
    async (id: string, text: string): Promise<SecondBrainAnswerResult | null> => {
      const response = await answerSecondBrainQuestion(id, text, t);
      if (response.error || !response.success) {
        if (response.error) fail(response.error);
        return null;
      }
      const result = response.success;
      apply((page) => ({
        ...page,
        questions: page.questions.filter((question) => question.id !== id),
        facts: [...page.facts, ...result.learned],
      }));
      // Which category and which thing a note lands under is the server's call, so the
      // page is read again rather than guessing where to put it.
      if (secondBrainAnswerLeftNotes(result)) void read('quiet');
      return result;
    },
    [apply, fail, read, t],
  );

  const skip = useCallback(
    async (id: string): Promise<boolean> => {
      const response = await skipSecondBrainQuestion(id, t);
      if (response.error) {
        fail(response.error);
        return false;
      }
      apply((page) => ({ ...page, questions: page.questions.filter((question) => question.id !== id) }));
      return true;
    },
    [apply, fail, t],
  );

  const createFact = useCallback(
    async (input: SecondBrainFactInput): Promise<boolean> => {
      const response = await createSecondBrainFact(input, t);
      if (response.error || !response.success) {
        if (response.error) fail(response.error);
        return false;
      }
      const fact = response.success;
      apply((page) => ({ ...page, facts: [...page.facts, fact] }));
      return true;
    },
    [apply, fail, t],
  );

  const editFact = useCallback(
    async (id: string, input: SecondBrainFactInput): Promise<boolean> => {
      const response = await editSecondBrainFact(id, input, t);
      if (response.error || !response.success) {
        if (response.error) fail(response.error);
        return false;
      }
      const fact = response.success;
      apply((page) => ({ ...page, facts: page.facts.map((item) => (item.id === id ? fact : item)) }));
      return true;
    },
    [apply, fail, t],
  );

  const deleteFact = useCallback(
    async (id: string): Promise<boolean> => {
      const response = await deleteSecondBrainFact(id, t);
      if (response.error) {
        fail(response.error);
        return false;
      }
      apply((page) => ({ ...page, facts: page.facts.filter((item) => item.id !== id) }));
      return true;
    },
    [apply, fail, t],
  );

  /** Says why a write failed, and reads the page again when it failed because the page was stale. */
  const failWrite = useCallback(
    (error: ApiErrorPayload) => {
      fail(error);
      if (error.errorKey && STALE_KEYS.has(error.errorKey)) void read('quiet');
    },
    [fail, read],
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
      apply((page) => ({ ...page, memory: secondBrainMemoryWithNote(page.memory, note) }));
      return true;
    },
    [apply, failWrite, t],
  );

  const deleteNote = useCallback(
    async (id: string): Promise<boolean> => {
      const response = await deleteSecondBrainNote(id, t);
      if (response.error) {
        failWrite(response.error);
        return false;
      }
      apply((page) => ({ ...page, memory: secondBrainMemoryWithoutNote(page.memory, id) }));
      return true;
    },
    [apply, failWrite, t],
  );

  const keepOldLine = useCallback(
    async (line: string): Promise<OldNoteKeepOutcome> => {
      const response = await keepSecondBrainOldNoteLine(line, t);
      if (response.error || !response.success) {
        // A full profile is said in the block, under the button, instead of a toast.
        if (response.error?.errorKey === 'SECOND_BRAIN_FACT_LIMIT_REACHED') return 'full';
        if (response.error) failWrite(response.error);
        return 'error';
      }
      const { lines, fact } = response.success;
      apply((page) => ({ ...page, oldNote: lines, facts: fact ? [...page.facts, fact] : page.facts }));
      return 'ok';
    },
    [apply, failWrite, t],
  );

  const discardOldLine = useCallback(
    async (line: string): Promise<boolean> => {
      const response = await discardSecondBrainOldNoteLine(line, t);
      if (response.error || !response.success) {
        if (response.error) failWrite(response.error);
        return false;
      }
      const { lines } = response.success;
      apply((page) => ({ ...page, oldNote: lines }));
      return true;
    },
    [apply, failWrite, t],
  );

  const clearOldNote = useCallback(async (): Promise<boolean> => {
    const response = await deleteSecondBrainOldNote(t);
    if (response.error) {
      fail(response.error);
      return false;
    }
    apply((page) => ({ ...page, oldNote: [] }));
    return true;
  }, [apply, fail, t]);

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
      apply((page) => ({ ...page, sources }));
      // A source feeds other blocks (routines feed two of them), so they are read again.
      void read('quiet');
    },
    [apply, fail, read, t],
  );

  /**
   * Records that a review is on screen. Only the first time counts on the server, and only
   * the first time is sent from here. An earlier week paged to is reported the same way.
   *
   * Nothing is shown when it fails: the briefing may mention the review once more, which is
   * not worth a toast over something the person is reading. The id is forgotten again so
   * the next time the review comes on screen it is reported.
   */
  const markReviewSeen = useCallback(
    (review: SecondBrainWeeklyReview) => {
      if (!secondBrainReviewNeedsSeen(review, seenReported.current)) return;
      seenReported.current.add(review.id);
      void markSecondBrainReviewSeen(review.id, t).then((response) => {
        if (response.error) seenReported.current.delete(review.id);
      });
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
          return false;
        }
        setEarlierReviews(response.success);
        return true;
      });
    }
    return reviewsRequest.current;
  }, [earlierReviews, fail, t]);

  /** Saves what the person wants from the week ahead. Blank text clears it. */
  const saveIntention = useCallback(
    async (id: string, text: string): Promise<boolean> => {
      const response = await setSecondBrainReviewIntention(id, text, t);
      if (response.error || !response.success) {
        if (response.error) failWrite(response.error);
        return false;
      }
      const review = response.success;
      apply((page) => (page.review?.id === review.id ? { ...page, review } : page));
      return true;
    },
    [apply, failWrite, t],
  );

  /**
   * The email switch. It is a notification preference like the others, so it is saved
   * through that call, and the screen shows what the server kept.
   */
  const toggleEmailAlerts = useCallback(
    async (enabled: boolean) => {
      setPendingEmailAlerts(enabled);
      const response = await updateNotificationPreferences({ secondBrainEmail: enabled });
      setPendingEmailAlerts(null);
      if (response.error) {
        fail(response.error);
        return;
      }
      const emailAlerts = response.data?.secondBrainEmail ?? enabled;
      apply((page) => ({ ...page, emailAlerts }));
    },
    [apply, fail],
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
    apply((page) => ({ ...page, insight: NO_OVERVIEW }));
    notify.success(t('SecondBrainAiOffDone'));
    void read('silent');
    return true;
  }, [apply, fail, read, t]);

  // The page's own review first, then the earlier ones once they are fetched.
  const newestReview = overview?.review ?? null;
  const reviews = useMemo(
    () => secondBrainReviewHistory(newestReview, earlierReviews),
    [newestReview, earlierReviews],
  );

  return {
    overview,
    status,
    loadError,
    reload,
    refresh,
    writing,
    insightError,
    writeInsight,
    reviewWriting,
    reviews,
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
