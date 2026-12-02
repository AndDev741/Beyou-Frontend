import { TFunction } from 'i18next';
import { getHttpClient, ApiError } from '../httpClient';
import { ApiErrorPayload, parseApiError } from '../apiError';
import { getLogger } from '../logger';
import type {
    SecondBrainAnswerResult,
    SecondBrainFact,
    SecondBrainFactInput,
    SecondBrainInsight,
    SecondBrainNote,
    SecondBrainOldNoteResult,
    SecondBrainOverview,
    SecondBrainQuestion,
    SecondBrainSource,
    SecondBrainSourceState,
    SecondBrainWeeklyReview,
} from '@beyou/types/secondBrain/secondBrain';

type Result<T> = { success?: T; error?: ApiErrorPayload };

/**
 * How long a client waits for the overview.
 *
 * The phone's client gives up on any request after 20 seconds unless the call says otherwise,
 * and the server takes up to 90 to write an overview (`SecondBrainAi.INSIGHT_BUDGET`, retry
 * included). So on the phone the request died, an error showed, and the overview was written
 * anyway and turned up on the next visit. 100 seconds is when the proxy in front of the API
 * drops a request, so the server always answers first. On the web this also replaces axios's
 * default of waiting forever.
 */
export const SECOND_BRAIN_INSIGHT_TIMEOUT_MS = 100_000;

/**
 * How long a client waits for the smaller calls that may end in a model call: an answer (the
 * model splits it into profile lines and notes), a refill (the model may write follow-ups) and
 * the weekly review (the model writes its paragraph). Each is one attempt of at most 45 seconds
 * on the server (`SecondBrainAi.SIDE_CALL_BUDGET`), and each has something to fall back on, so
 * the server answers well inside this.
 */
export const SECOND_BRAIN_ANSWER_TIMEOUT_MS = 60_000;
export const SECOND_BRAIN_REFILL_TIMEOUT_MS = 60_000;
export const SECOND_BRAIN_REVIEW_TIMEOUT_MS = 60_000;

/**
 * Second Brain: one read for the whole page, then small writes.
 *
 * Every failure is caught here and returned as `{ error }`, like the rest of `@beyou/api`, so
 * web and mobile handle it the same way and neither can throw out of a render.
 */

const fail = <T>(e: unknown, t: TFunction): Result<T> => {
    if (e instanceof ApiError) {
        getLogger().error(e);
        return { error: parseApiError(e) };
    }
    return { error: { message: t('UnexpectedError') } };
};

/** The whole page in one request, so opening it costs one read from the rate bucket. */
export async function getSecondBrain(t: TFunction): Promise<Result<SecondBrainOverview>> {
    try {
        const response = await getHttpClient().get<SecondBrainOverview>('/second-brain');
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Turns one source on or off. Answers every source, so the list on screen stays whole. */
export async function setSecondBrainSource(
    source: SecondBrainSource,
    enabled: boolean,
    t: TFunction,
): Promise<Result<SecondBrainSourceState[]>> {
    try {
        const response = await getHttpClient().put<SecondBrainSourceState[]>(
            `/second-brain/sources/${source}`,
            { enabled },
        );
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

export async function createSecondBrainFact(
    input: SecondBrainFactInput,
    t: TFunction,
): Promise<Result<SecondBrainFact>> {
    try {
        const response = await getHttpClient().post<SecondBrainFact>('/second-brain/facts', input);
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

export async function editSecondBrainFact(
    id: string,
    input: SecondBrainFactInput,
    t: TFunction,
): Promise<Result<SecondBrainFact>> {
    try {
        const response = await getHttpClient().put<SecondBrainFact>(`/second-brain/facts/${id}`, input);
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

export async function deleteSecondBrainFact(id: string, t: TFunction): Promise<Result<true>> {
    try {
        await getHttpClient().delete(`/second-brain/facts/${id}`);
        return { success: true };
    } catch (e) {
        return fail(e, t);
    }
}

/**
 * Asks the server to top the question list up. It decides what is due (a starter question, the
 * daily check-in, a follow-up written by the model) and answers the open list either way.
 */
export async function refillSecondBrainQuestions(t: TFunction): Promise<Result<SecondBrainQuestion[]>> {
    try {
        // No body. The timeout still has to ride along, so the body is spelled out as absent.
        const response = await getHttpClient().post<SecondBrainQuestion[]>(
            '/second-brain/questions/refill',
            undefined,
            { timeout: SECOND_BRAIN_REFILL_TIMEOUT_MS },
        );
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

export async function answerSecondBrainQuestion(
    id: string,
    answer: string,
    t: TFunction,
): Promise<Result<SecondBrainAnswerResult>> {
    try {
        const response = await getHttpClient().post<SecondBrainAnswerResult>(
            `/second-brain/questions/${id}/answer`,
            { answer },
            { timeout: SECOND_BRAIN_ANSWER_TIMEOUT_MS },
        );
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

export async function skipSecondBrainQuestion(id: string, t: TFunction): Promise<Result<SecondBrainQuestion>> {
    try {
        const response = await getHttpClient().post<SecondBrainQuestion>(`/second-brain/questions/${id}/skip`);
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/**
 * Has the model write the overview again. Slow: it is a model call, so show a pending state.
 * A client that gives up before the server answers should read the page again before showing
 * an error, since the overview may have been written all the same.
 */
export async function refreshSecondBrainInsight(t: TFunction): Promise<Result<SecondBrainInsight>> {
    try {
        const response = await getHttpClient().post<SecondBrainInsight>(
            '/second-brain/insight/refresh',
            undefined,
            { timeout: SECOND_BRAIN_INSIGHT_TIMEOUT_MS },
        );
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/**
 * Turns the AI side of the page off: the overview is deleted, and nothing of the page goes to
 * the model again until the person asks for a first overview. The profile, the notes, the
 * questions and the stored reviews all stay. Safe to call twice.
 */
export async function turnOffSecondBrainAi(t: TFunction): Promise<Result<true>> {
    try {
        await getHttpClient().delete('/second-brain/insight');
        return { success: true };
    } catch (e) {
        return fail(e, t);
    }
}

/**
 * Has the server write the last closed week's review when it is missing, or fill in the
 * paragraph it could not write before. Otherwise it answers the stored one untouched.
 *
 * `success` is null when the week has nothing to say (the server answers 204), which is not an
 * error. A review whose paragraph failed comes back with `text: null`, which is not one either.
 */
export async function writeSecondBrainReview(t: TFunction): Promise<Result<SecondBrainWeeklyReview | null>> {
    try {
        const response = await getHttpClient().post<SecondBrainWeeklyReview | undefined>(
            '/second-brain/reviews/write',
            undefined,
            { timeout: SECOND_BRAIN_REVIEW_TIMEOUT_MS },
        );
        // An empty answer is `undefined` from the phone's client and `""` from axios.
        const review = response.data;
        return { success: review && typeof review === 'object' ? review : null };
    } catch (e) {
        return fail(e, t);
    }
}

/** The stored reviews, newest first. `limit` is 1 to 52. */
export async function getSecondBrainReviews(
    limit: number,
    t: TFunction,
): Promise<Result<SecondBrainWeeklyReview[]>> {
    try {
        const response = await getHttpClient().get<SecondBrainWeeklyReview[]>('/second-brain/reviews', {
            params: { limit },
        });
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Records that the person saw a review on the page. Only the first call changes anything. */
export async function markSecondBrainReviewSeen(id: string, t: TFunction): Promise<Result<true>> {
    try {
        await getHttpClient().post(`/second-brain/reviews/${id}/seen`);
        return { success: true };
    } catch (e) {
        return fail(e, t);
    }
}

/**
 * Saves what the person wants from the week ahead, on the review of the last closed week.
 * Blank text clears it. Any other review answers 409 `SECOND_BRAIN_REVIEW_CLOSED`: its week
 * ahead is over, which includes the newest stored review once another week has closed.
 */
export async function setSecondBrainReviewIntention(
    id: string,
    text: string,
    t: TFunction,
): Promise<Result<SecondBrainWeeklyReview>> {
    try {
        const response = await getHttpClient().put<SecondBrainWeeklyReview>(
            `/second-brain/reviews/${id}/intention`,
            { text },
        );
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Rewrites one note about a thing. The note keeps its origin and its place in the timeline. */
export async function editSecondBrainNote(id: string, text: string, t: TFunction): Promise<Result<SecondBrainNote>> {
    try {
        const response = await getHttpClient().put<SecondBrainNote>(`/second-brain/notes/${id}`, { text });
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

export async function deleteSecondBrainNote(id: string, t: TFunction): Promise<Result<true>> {
    try {
        await getHttpClient().delete(`/second-brain/notes/${id}`);
        return { success: true };
    } catch (e) {
        return fail(e, t);
    }
}

/**
 * Moves one line of the old hidden note into the profile, as an "about you" line. `text` is a
 * line exactly as the overview sent it: the server finds the line by its text. A full profile
 * answers 409 `SECOND_BRAIN_FACT_LIMIT_REACHED` and nothing changes.
 */
export async function keepSecondBrainOldNoteLine(
    text: string,
    t: TFunction,
): Promise<Result<SecondBrainOldNoteResult>> {
    try {
        const response = await getHttpClient().post<SecondBrainOldNoteResult>('/second-brain/old-note/keep', { text });
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Drops one line of the old hidden note. Answers the lines still left. */
export async function discardSecondBrainOldNoteLine(
    text: string,
    t: TFunction,
): Promise<Result<SecondBrainOldNoteResult>> {
    try {
        const response = await getHttpClient().post<SecondBrainOldNoteResult>('/second-brain/old-note/discard', {
            text,
        });
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Deletes whatever is left of the old hidden note, every line at once. */
export async function deleteSecondBrainOldNote(t: TFunction): Promise<Result<true>> {
    try {
        await getHttpClient().delete('/second-brain/old-note');
        return { success: true };
    } catch (e) {
        return fail(e, t);
    }
}
