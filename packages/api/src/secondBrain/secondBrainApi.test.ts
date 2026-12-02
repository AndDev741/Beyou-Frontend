import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setHttpClient, setLogger } from '../index';
import { ApiError, type HttpClient } from '../httpClient';
import {
    SECOND_BRAIN_ANSWER_TIMEOUT_MS,
    SECOND_BRAIN_INSIGHT_TIMEOUT_MS,
    SECOND_BRAIN_REFILL_TIMEOUT_MS,
    SECOND_BRAIN_REVIEW_TIMEOUT_MS,
    answerSecondBrainQuestion,
    deleteSecondBrainNote,
    deleteSecondBrainOldNote,
    discardSecondBrainOldNoteLine,
    editSecondBrainNote,
    getSecondBrain,
    getSecondBrainReviews,
    keepSecondBrainOldNoteLine,
    markSecondBrainReviewSeen,
    refillSecondBrainQuestions,
    refreshSecondBrainInsight,
    setSecondBrainReviewIntention,
    turnOffSecondBrainAi,
    writeSecondBrainReview,
} from './secondBrainApi';
import { updateNotificationPreferences } from '../notification/notificationPreferences';

const t = ((key: string) => key) as never;

const client = (patch: Partial<HttpClient>): HttpClient => ({
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    ...patch,
});

beforeEach(() => setLogger({ error: () => {} }));

/**
 * The routes and bodies of the memory and old-note calls, as the wire contract pins them. The
 * backend is built against the same contract in parallel, so a path typed differently on
 * either side shows up here before it shows up as a 404 on the page.
 */
describe('Second Brain memory calls', () => {
    it('edits a note with its text and answers the note the server kept', async () => {
        const note = { id: 'n1', text: 'Rain stops me', origin: 'ANSWER' };
        const put = vi.fn(async () => ({ data: note, headers: {} }) as never);
        setHttpClient(client({ put }));

        const result = await editSecondBrainNote('n1', 'Rain stops me', t);

        expect(put).toHaveBeenCalledWith('/second-brain/notes/n1', { text: 'Rain stops me' });
        expect(result).toEqual({ success: note });
    });

    it('deletes a note, which answers no body', async () => {
        const del = vi.fn(async () => ({ data: undefined, headers: {} }) as never);
        setHttpClient(client({ delete: del }));

        expect(await deleteSecondBrainNote('n1', t)).toEqual({ success: true });
        expect(del).toHaveBeenCalledWith('/second-brain/notes/n1');
    });

    it('sends an old-note line back exactly as it came, to keep or to drop', async () => {
        const post = vi.fn(async () => ({ data: { lines: ['Other line.'], fact: null }, headers: {} }) as never);
        setHttpClient(client({ post }));

        await keepSecondBrainOldNoteLine('  Likes tea.', t);
        await discardSecondBrainOldNoteLine('Has a dog.', t);

        expect(post).toHaveBeenNthCalledWith(1, '/second-brain/old-note/keep', { text: '  Likes tea.' });
        expect(post).toHaveBeenNthCalledWith(2, '/second-brain/old-note/discard', { text: 'Has a dog.' });
    });

    it('deletes the whole old note', async () => {
        const del = vi.fn(async () => ({ data: undefined, headers: {} }) as never);
        setHttpClient(client({ delete: del }));

        expect(await deleteSecondBrainOldNote(t)).toEqual({ success: true });
        expect(del).toHaveBeenCalledWith('/second-brain/old-note');
    });

    /** The page tells a full profile apart from any other failure, so the key has to survive. */
    it('passes a full profile back as its error key', async () => {
        const post = vi.fn(async () => {
            throw new ApiError(409, { errorKey: 'SECOND_BRAIN_FACT_LIMIT_REACHED' });
        });
        setHttpClient(client({ post }));

        const result = await keepSecondBrainOldNoteLine('Likes tea.', t);

        expect(result.error?.errorKey).toBe('SECOND_BRAIN_FACT_LIMIT_REACHED');
    });
});

/**
 * The phone's client aborts a request at 20 seconds unless the call names its own limit, and
 * these four can each wait on a model. Without the limit the phone showed an error for an
 * overview the server went on to write. Each call is checked on its own, because a new call
 * copied from one of its neighbours is how the limit gets left off.
 */
describe('Second Brain calls that wait on a model', () => {
    const answering = (data: unknown) => vi.fn(async () => ({ data, headers: {} }) as never);

    it('gives the overview 100 seconds, above the 90 the server takes at most', async () => {
        const post = answering({ text: 'A read.', verdict: 'ON_COURSE', generatedAt: null, stale: false });
        setHttpClient(client({ post }));

        await refreshSecondBrainInsight(t);

        expect(SECOND_BRAIN_INSIGHT_TIMEOUT_MS).toBe(100_000);
        expect(post).toHaveBeenCalledWith('/second-brain/insight/refresh', undefined, {
            timeout: SECOND_BRAIN_INSIGHT_TIMEOUT_MS,
        });
    });

    it('gives an answer 60 seconds, and still sends the answer as the body', async () => {
        const post = answering({ question: { id: 'q1' }, learned: [], notes: [] });
        setHttpClient(client({ post }));

        await answerSecondBrainQuestion('q1', 'Rain stops me', t);

        expect(SECOND_BRAIN_ANSWER_TIMEOUT_MS).toBe(60_000);
        expect(post).toHaveBeenCalledWith(
            '/second-brain/questions/q1/answer',
            { answer: 'Rain stops me' },
            { timeout: SECOND_BRAIN_ANSWER_TIMEOUT_MS },
        );
    });

    it('gives a refill 60 seconds', async () => {
        const post = answering([]);
        setHttpClient(client({ post }));

        await refillSecondBrainQuestions(t);

        expect(SECOND_BRAIN_REFILL_TIMEOUT_MS).toBe(60_000);
        expect(post).toHaveBeenCalledWith('/second-brain/questions/refill', undefined, {
            timeout: SECOND_BRAIN_REFILL_TIMEOUT_MS,
        });
    });

    it('gives the weekly review 60 seconds', async () => {
        const post = answering({ id: 'r1', weekStart: '2026-11-23' });
        setHttpClient(client({ post }));

        await writeSecondBrainReview(t);

        expect(SECOND_BRAIN_REVIEW_TIMEOUT_MS).toBe(60_000);
        expect(post).toHaveBeenCalledWith('/second-brain/reviews/write', undefined, {
            timeout: SECOND_BRAIN_REVIEW_TIMEOUT_MS,
        });
    });

    /** What the phone's client throws when its own clock runs out: status 0 and no body. */
    it('answers a timed out overview as an error and does not throw', async () => {
        const post = vi.fn(async () => {
            throw new ApiError(0, undefined, 'Request timed out after 100000ms');
        });
        setHttpClient(client({ post }));

        const result = await refreshSecondBrainInsight(t);

        expect(result.success).toBeUndefined();
        expect(result.error).toBeDefined();
    });

    /** The page read is one database read and keeps the client's default limit. */
    it('leaves the page read on the default limit', async () => {
        const get = answering({ questions: [] });
        setHttpClient(client({ get }));

        await getSecondBrain(t);

        expect(get).toHaveBeenCalledWith('/second-brain');
    });
});

describe('Second Brain weekly review calls', () => {
    const review = { id: 'r1', weekStart: '2026-11-23', weekEnd: '2026-11-29', text: null, intention: null };

    it('answers the review the server wrote', async () => {
        const post = vi.fn(async () => ({ data: review, headers: {} }) as never);
        setHttpClient(client({ post }));

        expect(await writeSecondBrainReview(t)).toEqual({ success: review });
    });

    /**
     * 204: the week has nothing to say. The phone's client leaves the body undefined and axios
     * hands back an empty string, and both have to read as "no review" and not as a failure.
     */
    it.each([[undefined], ['']])('answers null for an empty week (body %j)', async (body) => {
        const post = vi.fn(async () => ({ data: body, headers: {} }) as never);
        setHttpClient(client({ post }));

        const result = await writeSecondBrainReview(t);

        expect(result).toEqual({ success: null });
        expect(result.error).toBeUndefined();
    });

    it('reads earlier reviews with the limit as a query parameter', async () => {
        const get = vi.fn(async () => ({ data: [review], headers: {} }) as never);
        setHttpClient(client({ get }));

        const result = await getSecondBrainReviews(12, t);

        expect(get).toHaveBeenCalledWith('/second-brain/reviews', { params: { limit: 12 } });
        expect(result).toEqual({ success: [review] });
    });

    it('marks a review seen, which answers no body', async () => {
        const post = vi.fn(async () => ({ data: undefined, headers: {} }) as never);
        setHttpClient(client({ post }));

        expect(await markSecondBrainReviewSeen('r1', t)).toEqual({ success: true });
        expect(post).toHaveBeenCalledWith('/second-brain/reviews/r1/seen');
    });

    it('saves the intention as text, blank included, and answers the review', async () => {
        const kept = { ...review, intention: 'Train on Tuesday instead' };
        const put = vi.fn(async () => ({ data: kept, headers: {} }) as never);
        setHttpClient(client({ put }));

        const result = await setSecondBrainReviewIntention('r1', 'Train on Tuesday instead', t);
        await setSecondBrainReviewIntention('r1', '', t);

        expect(put).toHaveBeenNthCalledWith(1, '/second-brain/reviews/r1/intention', {
            text: 'Train on Tuesday instead',
        });
        expect(put).toHaveBeenNthCalledWith(2, '/second-brain/reviews/r1/intention', { text: '' });
        expect(result).toEqual({ success: kept });
    });

    /** The page tells "this week is gone" apart from any other failure, so the key survives. */
    it.each([
        [409, 'SECOND_BRAIN_REVIEW_CLOSED'],
        [404, 'SECOND_BRAIN_REVIEW_NOT_FOUND'],
    ])('passes a %i back as its error key', async (status, errorKey) => {
        const put = vi.fn(async () => {
            throw new ApiError(status, { errorKey });
        });
        setHttpClient(client({ put }));

        const result = await setSecondBrainReviewIntention('r0', 'Too late', t);

        expect(result.error?.errorKey).toBe(errorKey);
    });
});

describe('turning the AI side off, and the email switch', () => {
    it('deletes the overview', async () => {
        const del = vi.fn(async () => ({ data: undefined, headers: {} }) as never);
        setHttpClient(client({ delete: del }));

        expect(await turnOffSecondBrainAi(t)).toEqual({ success: true });
        expect(del).toHaveBeenCalledWith('/second-brain/insight');
    });

    /** No route of its own: the switch is a notification preference like the others. */
    it('sends the email switch through the notification preferences, alone in the body', async () => {
        const put = vi.fn(async () => ({ data: { secondBrainEmail: true }, headers: {} }) as never);
        setHttpClient(client({ put }));

        const result = await updateNotificationPreferences({ secondBrainEmail: true });

        expect(put).toHaveBeenCalledWith('/notification/preferences', { secondBrainEmail: true });
        expect(result.data?.secondBrainEmail).toBe(true);
    });
});
