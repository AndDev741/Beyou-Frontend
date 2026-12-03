import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
    DailyBriefing,
    BriefingGoal,
    BriefingNarrative,
    BriefingOpenItem,
} from '@beyou/types/briefing/briefing';
import {
    shouldOpenBriefing,
    resolveOpenItem,
    allOpenItems,
    groupOpenItemsByDay,
    recoveryIsUrgent,
    briefingGoals,
    briefingStudy,
    briefingStudyRecap,
    briefingSecondBrain,
    pollNarrative,
    withNarrative,
    NARRATIVE_GAVE_UP,
    goalPaceMessage,
    showsExpectedPace,
} from './briefingRules';

/**
 * The gate and the optimistic update.
 *
 * Both are shared precisely because they are the parts that would drift between web and
 * mobile, so the tests read as statements about the product rather than about a function.
 */

const item = (id: string, date = '2026-09-12'): BriefingOpenItem => ({
    snapshotCheckId: id,
    snapshotId: 'snap-' + id,
    date,
    routineId: 'routine',
    routineName: 'Morning',
    itemType: 'HABIT',
    itemName: 'Item ' + id,
    itemIconId: 'icon',
    sectionName: 'Warm-up',
    xpIfCheckedNow: 8,
});

const goal = (id: string): BriefingGoal => ({
    id,
    name: 'Goal ' + id,
    iconId: 'icon',
    currentValue: 2,
    targetValue: 10,
    unit: 'times',
    endDate: '2026-12-01',
    daysRemaining: 79,
    percentComplete: 20,
    remainingValue: 8,
    requiredPerDay: 0.1,
    expectedPercent: 30,
    pace: 'BEHIND',
});

const briefing = (over: Partial<DailyBriefing> = {}): DailyBriefing => ({
    date: '2026-09-13',
    yesterday: {
        date: '2026-09-12',
        hadRoutine: true,
        complete: false,
        doneCount: 1,
        skippedCount: 0,
        xpEarned: 20,
        openItems: [item('a'), item('b')],
        focusCycles: 0,
        moodLevel: null,
    },
    today: {
        scheduledItemCount: 4,
        scheduledToday: true,
        currentStreak: 3,
        bestStreak: 9,
        goalsApproaching: [],
        recovery: null,
        goalsAhead: [],
    },
    narrative: { status: 'READY', todayLines: ['a'], yesterdayLines: ['b'] },
    seenAt: null,
    ...over,
});

describe('shouldOpenBriefing', () => {
    it('opens on a morning with something to say', () => {
        expect(shouldOpenBriefing({ briefing: briefing() })).toBe(true);
    });

    /** The reason seenAt is a server column and not localStorage. */
    it('stays closed once the server says it was seen', () => {
        expect(shouldOpenBriefing({ briefing: briefing({ seenAt: '2026-09-13T07:00:00Z' }) }))
            .toBe(false);
    });

    /**
     * An account with no yesterday and nothing on today gets silence. A dialog that says
     * "nothing happened" every morning is one people learn to close unread.
     */
    it('stays closed when there is nothing to say', () => {
        const empty = briefing({
            yesterday: {
                date: '2026-09-12', hadRoutine: false, complete: false, doneCount: 0,
                skippedCount: 0, xpEarned: 0, openItems: [], focusCycles: 0, moodLevel: null,
            },
            today: {
                scheduledItemCount: 0, scheduledToday: false, currentStreak: 0,
                bestStreak: 0, goalsApproaching: [], recovery: null, goalsAhead: [],
            },
        });
        expect(shouldOpenBriefing({ briefing: empty })).toBe(false);
    });

    /** A goal months out is still where the user is heading, so it earns the dialog. */
    it('opens on an open goal alone', () => {
        const onlyAGoal = briefing({
            yesterday: {
                date: '2026-09-12', hadRoutine: false, complete: false, doneCount: 0,
                skippedCount: 0, xpEarned: 0, openItems: [], focusCycles: 0, moodLevel: null,
            },
            today: {
                scheduledItemCount: 0, scheduledToday: false, currentStreak: 0,
                bestStreak: 0, goalsApproaching: [], recovery: null, goalsAhead: [goal('far')],
            },
        });
        expect(shouldOpenBriefing({ briefing: onlyAGoal })).toBe(true);
    });

    /** Mirrors the server's worthShowing: study counts like a routine, on either side of the night. */
    it('opens on study alone, today or yesterday', () => {
        const quiet = {
            yesterday: {
                date: '2026-09-12', hadRoutine: false, complete: false, doneCount: 0,
                skippedCount: 0, xpEarned: 0, openItems: [], focusCycles: 0, moodLevel: null,
            },
            today: {
                scheduledItemCount: 0, scheduledToday: false, currentStreak: 0,
                bestStreak: 0, goalsApproaching: [], recovery: null, goalsAhead: [],
            },
        };
        const studyToday = briefing({
            ...quiet,
            today: { ...quiet.today, study: [{ cycleName: 'Concurso', startTime: null, minutes: 60, entries: [] }] },
        });
        const studiedYesterday = briefing({ ...quiet, yesterday: { ...quiet.yesterday, studyMinutes: 45, conceptsUnderstood: 0 } });
        const restAndNothing = briefing({ ...quiet, today: { ...quiet.today, study: [] } });
        expect(shouldOpenBriefing({ briefing: studyToday })).toBe(true);
        expect(shouldOpenBriefing({ briefing: studiedYesterday })).toBe(true);
        expect(shouldOpenBriefing({ briefing: restAndNothing })).toBe(false);
    });

    /** Finishing a day is the good outcome and it earns the dialog. */
    it('opens on a finished yesterday with nothing left open', () => {
        const finished = briefing({
            yesterday: {
                date: '2026-09-12', hadRoutine: true, complete: true, doneCount: 5,
                skippedCount: 0, xpEarned: 60, openItems: [], focusCycles: 2, moodLevel: 4,
            },
        });
        expect(shouldOpenBriefing({ briefing: finished })).toBe(true);
    });

    it('yields to the tutorial', () => {
        expect(shouldOpenBriefing({ briefing: briefing(), tutorialActive: true })).toBe(false);
    });

    /** The dashboard refetches on focus; a dismissal must not be undone by that. */
    it('does not reopen after the user closed it in this session', () => {
        expect(shouldOpenBriefing({ briefing: briefing(), dismissedThisSession: true }))
            .toBe(false);
    });

    it('handles no briefing at all', () => {
        expect(shouldOpenBriefing({ briefing: null })).toBe(false);
    });
});

describe('resolveOpenItem', () => {
    it('removes the item and moves the done count', () => {
        const after = resolveOpenItem(briefing(), 'a', 'checked');

        expect(after.yesterday.openItems.map((i) => i.snapshotCheckId)).toEqual(['b']);
        expect(after.yesterday.doneCount).toBe(2);
        expect(after.yesterday.skippedCount).toBe(0);
    });

    it('counts a skip as a skip and not as a check', () => {
        const after = resolveOpenItem(briefing(), 'a', 'skipped');

        expect(after.yesterday.doneCount).toBe(1);
        expect(after.yesterday.skippedCount).toBe(1);
    });

    /** The caller should not have to know which list the row was in. */
    it('reaches into the older-days list too', () => {
        const withRecovery = briefing({
            today: {
                ...briefing().today,
                recovery: {
                    oldestOpenDay: '2026-09-07',
                    daysUntilExpiry: 2,
                    remainingXpPercent: 20,
                    openItems: [item('old', '2026-09-07'), item('older', '2026-09-08')],
                },
            },
        });

        const after = resolveOpenItem(withRecovery, 'old', 'checked');

        expect(after.today.recovery?.openItems.map((i) => i.snapshotCheckId)).toEqual(['older']);
        // Yesterday's counts are untouched: the row was not from yesterday.
        expect(after.yesterday.doneCount).toBe(1);
    });

    /** An emptied window loses the affordance rather than collapsing to an empty accordion. */
    it('drops the recovery window once its last item is resolved', () => {
        const withRecovery = briefing({
            today: {
                ...briefing().today,
                recovery: {
                    oldestOpenDay: '2026-09-07',
                    daysUntilExpiry: 1,
                    remainingXpPercent: 20,
                    openItems: [item('only', '2026-09-07')],
                },
            },
        });

        expect(resolveOpenItem(withRecovery, 'only', 'checked').today.recovery).toBeNull();
    });

    it('returns the same object when nothing matched', () => {
        const original = briefing();
        expect(resolveOpenItem(original, 'missing', 'checked')).toBe(original);
    });
});

describe('allOpenItems', () => {
    it('puts yesterday ahead of the older days', () => {
        const withRecovery = briefing({
            today: {
                ...briefing().today,
                recovery: {
                    oldestOpenDay: '2026-09-07',
                    daysUntilExpiry: 3,
                    remainingXpPercent: 40,
                    openItems: [item('old', '2026-09-07')],
                },
            },
        });

        expect(allOpenItems(withRecovery).map((i) => i.snapshotCheckId))
            .toEqual(['a', 'b', 'old']);
    });
});

describe('recoveryIsUrgent', () => {
    /** One day left means tonight. Anything longer is information, not a deadline. */
    it('is urgent only on the last night', () => {
        const at = (days: number) =>
            recoveryIsUrgent(briefing({
                today: {
                    ...briefing().today,
                    recovery: {
                        oldestOpenDay: '2026-09-07',
                        daysUntilExpiry: days,
                        remainingXpPercent: 20,
                        openItems: [item('old', '2026-09-07')],
                    },
                },
            }));

        expect(at(1)).toBe(true);
        expect(at(2)).toBe(false);
    });

    it('is never urgent with no window', () => {
        expect(recoveryIsUrgent(briefing())).toBe(false);
    });
});

/**
 * A briefing whose shape is not what the types promise.
 *
 * Not a hypothetical: the dialog is gated from inside the dashboard's render, so a response
 * that does not deserialize the way this expects used to throw through the dashboard itself
 * and leave the user with a blank home screen. A briefing that cannot be understood is a
 * briefing not worth showing.
 */
describe('malformed responses', () => {
    const broken = { date: '2026-09-13' } as unknown as DailyBriefing;

    it('does not open, and does not throw', () => {
        expect(() => shouldOpenBriefing({ briefing: broken })).not.toThrow();
        expect(shouldOpenBriefing({ briefing: broken })).toBe(false);
    });

    it('survives the readers too', () => {
        expect(allOpenItems(broken)).toEqual([]);
        expect(recoveryIsUrgent(broken)).toBe(false);
        expect(resolveOpenItem(broken, 'anything', 'checked')).toBe(broken);
    });
});

/**
 * The older-days list groups by day, and the reason is the whole point of the panel.
 *
 * A row reading "Morning, worth 3 XP" cannot be answered. "Did I do this?" is a question about
 * a DAY: people remember last Monday, not a habit floating free of one.
 */
describe('groupOpenItemsByDay', () => {
    it('groups by day, oldest first', () => {
        const groups = groupOpenItemsByDay([
            item('c', '2026-09-10'),
            item('a', '2026-09-08'),
            item('d', '2026-09-10'),
            item('b', '2026-09-09'),
        ]);

        expect(groups.map((g) => g.date)).toEqual(['2026-09-08', '2026-09-09', '2026-09-10']);
        expect(groups[2].items.map((i) => i.snapshotCheckId)).toEqual(['c', 'd']);
    });

    /** Within a day, the server's order is kept — it is already the routine's own order. */
    it('preserves the incoming order inside a day', () => {
        const groups = groupOpenItemsByDay([
            item('second', '2026-09-08'),
            item('first', '2026-09-08'),
        ]);

        expect(groups).toHaveLength(1);
        expect(groups[0].items.map((i) => i.snapshotCheckId)).toEqual(['second', 'first']);
    });

    it('handles an empty list', () => {
        expect(groupOpenItemsByDay([])).toEqual([]);
    });
});

/**
 * Asking for it back from the configuration screen.
 *
 * The suppressions exist to stop the dialog appearing UNASKED; this is the opposite, so it
 * beats them. It does not beat "nothing to say", because the honest answer to asking for an
 * empty briefing is nothing at all rather than an empty modal.
 */
describe('forceOpen', () => {
    it('reopens a briefing the server already marked seen', () => {
        const seen = briefing({ seenAt: '2026-09-13T07:00:00Z' });

        expect(shouldOpenBriefing({ briefing: seen })).toBe(false);
        expect(shouldOpenBriefing({ briefing: seen, forceOpen: true })).toBe(true);
    });

    it('reopens one closed earlier in this session', () => {
        expect(
            shouldOpenBriefing({ briefing: briefing(), dismissedThisSession: true, forceOpen: true }),
        ).toBe(true);
    });

    it('still shows nothing when there is nothing to show', () => {
        const empty = briefing({
            yesterday: {
                date: '2026-09-12', hadRoutine: false, complete: false, doneCount: 0,
                skippedCount: 0, xpEarned: 0, openItems: [], focusCycles: 0, moodLevel: null,
            },
            today: {
                scheduledItemCount: 0, scheduledToday: false, currentStreak: 0,
                bestStreak: 0, goalsApproaching: [], recovery: null, goalsAhead: [],
            },
        });

        expect(shouldOpenBriefing({ briefing: empty, forceOpen: true })).toBe(false);
    });

    /** The tutorial still wins: it owns the screen with its own overlay. */
    it('does not fight the tutorial', () => {
        expect(
            shouldOpenBriefing({ briefing: briefing(), tutorialActive: true, forceOpen: true }),
        ).toBe(false);
    });
});

describe('briefingGoals', () => {
    it('reads goalsAhead', () => {
        const b = briefing();
        b.today = { ...b.today, goalsAhead: [goal('ahead')], goalsApproaching: [goal('legacy')] };
        expect(briefingGoals(b).map((g) => g.id)).toEqual(['ahead']);
    });

    /** A new app build can meet a server that predates the field, for one deploy gap. */
    it('falls back to the legacy list from an older server', () => {
        const b = briefing();
        const { goalsAhead: _dropped, ...older } = { ...b.today, goalsApproaching: [goal('legacy')] };
        b.today = older as DailyBriefing['today'];
        expect(briefingGoals(b).map((g) => g.id)).toEqual(['legacy']);
    });
});

describe('withNarrative', () => {
    it('swaps the prose and keeps what the user changed meanwhile', () => {
        const resolved = resolveOpenItem(briefing(), 'a', 'checked');
        const ready: BriefingNarrative = { status: 'READY', todayLines: ['new'], yesterdayLines: [] };

        const next = withNarrative(resolved, ready);

        expect(next.narrative).toEqual(ready);
        expect(next.yesterday.openItems.map((i) => i.snapshotCheckId)).toEqual(['b']);
    });
});

/**
 * The poll is the fix for the skeleton that never ended. These pin the three ways it can
 * finish: the prose arrives, the server says it never will, or the schedule runs out.
 */
describe('pollNarrative', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    const pending: BriefingNarrative = { status: 'PENDING', todayLines: [], yesterdayLines: [] };
    const ready: BriefingNarrative = { status: 'READY', todayLines: ['t'], yesterdayLines: ['y'] };

    it('keeps asking while pending and reports the prose once it lands', async () => {
        vi.useFakeTimers();
        const fetch = vi.fn<[], Promise<BriefingNarrative | null>>()
            .mockResolvedValueOnce(pending)
            .mockResolvedValueOnce(ready);
        const settled = vi.fn();

        pollNarrative(fetch, settled, [10, 10, 10]);
        await vi.advanceTimersByTimeAsync(10);
        expect(settled).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(10);

        expect(fetch).toHaveBeenCalledTimes(2);
        expect(settled).toHaveBeenCalledTimes(1);
        expect(settled).toHaveBeenCalledWith(ready);
        await vi.advanceTimersByTimeAsync(100);
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('treats a failed ask as still pending', async () => {
        vi.useFakeTimers();
        const fetch = vi.fn<[], Promise<BriefingNarrative | null>>()
            .mockResolvedValueOnce(null)
            .mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce(ready);
        const settled = vi.fn();

        pollNarrative(fetch, settled, [10, 10, 10]);
        await vi.advanceTimersByTimeAsync(30);

        expect(settled).toHaveBeenCalledTimes(1);
        expect(settled).toHaveBeenCalledWith(ready);
    });

    it('stops at once when the server says the prose is unavailable', async () => {
        vi.useFakeTimers();
        const unavailable: BriefingNarrative = { status: 'UNAVAILABLE', todayLines: [], yesterdayLines: [] };
        const fetch = vi.fn<[], Promise<BriefingNarrative | null>>().mockResolvedValue(unavailable);
        const settled = vi.fn();

        pollNarrative(fetch, settled, [10, 10, 10]);
        await vi.advanceTimersByTimeAsync(100);

        expect(fetch).toHaveBeenCalledTimes(1);
        expect(settled).toHaveBeenCalledTimes(1);
        expect(settled).toHaveBeenCalledWith(unavailable);
    });

    /** The skeleton must always end, even when the model never answers. */
    it('gives up when the schedule runs out', async () => {
        vi.useFakeTimers();
        const fetch = vi.fn<[], Promise<BriefingNarrative | null>>().mockResolvedValue(pending);
        const settled = vi.fn();

        pollNarrative(fetch, settled, [10, 10]);
        await vi.advanceTimersByTimeAsync(100);

        expect(fetch).toHaveBeenCalledTimes(2);
        expect(settled).toHaveBeenCalledTimes(1);
        expect(settled).toHaveBeenCalledWith(NARRATIVE_GAVE_UP);
    });

    it('reports nothing after it is cancelled', async () => {
        vi.useFakeTimers();
        const fetch = vi.fn<[], Promise<BriefingNarrative | null>>().mockResolvedValue(ready);
        const settled = vi.fn();

        const cancel = pollNarrative(fetch, settled, [10]);
        cancel();
        await vi.advanceTimersByTimeAsync(100);

        expect(fetch).not.toHaveBeenCalled();
        expect(settled).not.toHaveBeenCalled();
    });
});

describe('goalPaceMessage', () => {
    const fmt = (value: number) => `#${value}`;

    it('asks a behind goal for its daily amount', () => {
        expect(goalPaceMessage({ ...goal('g'), pace: 'BEHIND', remainingValue: 25, daysRemaining: 9 }, fmt)).toEqual({
            key: 'BriefingGoalPaceBehind',
            params: { perDay: '#2.5', unit: 'times' },
            tone: 'flame',
        });
    });

    const behind = (remainingValue: number, daysRemaining: number) =>
        goalPaceMessage({ ...goal('g'), pace: 'BEHIND', remainingValue, daysRemaining }, (value) => value.toFixed(1));

    /**
     * Twelve books in a year is 0.03 a day, which one decimal turns into "0 books a day still
     * gets you there". Under one a day the amount moves to the week, then to the month.
     */
    it('words a slow goal in the period where the amount is at least one', () => {
        expect(behind(10, 9)).toEqual({ key: 'BriefingGoalPaceBehind', params: { perDay: '1.0', unit: 'times' }, tone: 'flame' });
        expect(behind(20, 29)).toEqual({ key: 'BriefingGoalPaceBehindWeek', params: { amount: '4.7', unit: 'times' }, tone: 'flame' });
        expect(behind(8, 79)).toEqual({ key: 'BriefingGoalPaceBehindMonth', params: { amount: '3.0', unit: 'times' }, tone: 'flame' });
    });

    /**
     * The three goals on the Second Brain page that read as nonsense on 2026-11-22: "3.5
     * documents a week" for five documents in nine days, and a bare "Behind pace." for one
     * book in 39 days. A rate needs two of its periods to fit in the time left; anything
     * else says what is left and in how many days.
     */
    it('says what is left and in how many days when no period fits twice', () => {
        expect(behind(5, 9)).toEqual({ key: 'BriefingGoalPaceBehindLeft', params: { amount: '5.0', count: 9 }, tone: 'flame' });
        expect(behind(1, 39)).toEqual({ key: 'BriefingGoalPaceBehindLeft', params: { amount: '1.0', count: 39 }, tone: 'flame' });
        expect(behind(1, 1)).toEqual({ key: 'BriefingGoalPaceBehindLeft', params: { amount: '1.0', count: 1 }, tone: 'flame' });
    });

    /**
     * The server rounds requiredPerDay to one decimal: one in fifteen days came as 0.1 and read
     * "3 a month". Four in ninety days comes as 0.0, which is still a rate to word.
     */
    it('works the amounts out from the remainder, not the rounded daily rate', () => {
        const slow = { ...goal('g'), pace: 'BEHIND' as const, remainingValue: 4, daysRemaining: 89, requiredPerDay: 0 };
        expect(goalPaceMessage(slow, (value) => value.toFixed(1))).toEqual({
            key: 'BriefingGoalPaceBehindMonth',
            params: { amount: '1.3', unit: 'times' },
            tone: 'flame',
        });
    });

    it('asks for the whole remainder on the last day', () => {
        expect(behind(0.5, 0)).toEqual({ key: 'BriefingGoalPaceBehind', params: { perDay: '0.5', unit: 'times' }, tone: 'flame' });
    });

    it('words a slow goal that is on pace the same way', () => {
        expect(goalPaceMessage({ ...goal('g'), pace: 'ON_TRACK', remainingValue: 7, daysRemaining: 13 }, fmt)).toEqual({
            key: 'BriefingGoalPaceOnTrackLeft',
            params: { amount: '#7', count: 13 },
            tone: 'muted',
        });
        expect(goalPaceMessage({ ...goal('g'), pace: 'ON_TRACK', remainingValue: 10, daysRemaining: 19 }, fmt)).toEqual({
            key: 'BriefingGoalPaceOnTrackWeek',
            params: { amount: '#3.5', unit: 'times' },
            tone: 'muted',
        });
        expect(goalPaceMessage({ ...goal('g'), pace: 'ON_TRACK', requiredPerDay: null }, fmt))
            .toEqual({ key: 'BriefingGoalPaceOnTrackPlain', tone: 'muted' });
    });

    /** "0 of 1 interview, 15 days left" has no pace to be behind on. The days left say it all. */
    it('says nothing for a one-time goal', () => {
        expect(goalPaceMessage({ ...goal('g'), pace: 'ONE_TIME', targetValue: 1, currentValue: 0, requiredPerDay: null }, fmt))
            .toBeNull();
        expect(showsExpectedPace({ ...goal('g'), pace: 'ONE_TIME' })).toBe(false);
    });

    /** The XP is paid on completion, so a met target is a reward still waiting. */
    it('points a reached goal at marking it done', () => {
        expect(goalPaceMessage({ ...goal('g'), pace: 'REACHED', requiredPerDay: null }, fmt)?.key)
            .toBe('BriefingGoalPaceReached');
    });

    it('says nothing for a behind goal with no amount to ask for', () => {
        expect(goalPaceMessage({ ...goal('g'), pace: 'BEHIND', requiredPerDay: null }, fmt)).toBeNull();
    });

    /** A goal from a server older than the pace fields keeps its old row, no guessed verdict. */
    it('says nothing for a goal without a pace', () => {
        const older = { ...goal('g') } as Partial<BriefingGoal>;
        delete older.pace;
        expect(goalPaceMessage(older as BriefingGoal, fmt)).toBeNull();
    });

    it('only ticks the bar while there is still a pace to be on', () => {
        expect(showsExpectedPace({ ...goal('g'), pace: 'ON_TRACK' })).toBe(true);
        expect(showsExpectedPace({ ...goal('g'), pace: 'OVERDUE' })).toBe(false);
        expect(showsExpectedPace({ ...goal('g'), pace: 'REACHED' })).toBe(false);
    });
});

describe('briefingStudy', () => {
    const cycle = (cycleName: string, minutes: number) => ({
        cycleName, startTime: '19:00', minutes,
        entries: [{ title: 'Understand Crase', mode: 'GOAL' as const, minutesToday: 70 }],
    });

    it('lists the cycles with minutes today', () => {
        const b = briefing();
        b.today = { ...b.today, study: [cycle('Concurso', 180), cycle('Faculdade', 0)] };
        expect(briefingStudy(b).map((c) => c.cycleName)).toEqual(['Concurso']);
    });

    /** A server from before the study cycle sends none of these fields. */
    it('reads an older server as no study at all', () => {
        const b = briefing();
        expect(briefingStudy(b)).toEqual([]);
        expect(briefingStudyRecap(b)).toBeNull();
    });

    it("recaps yesterday's study only when there is something to say", () => {
        const b = briefing();
        b.yesterday = { ...b.yesterday, studyMinutes: 190, conceptsUnderstood: 1 };
        expect(briefingStudyRecap(b)).toEqual({ minutes: 190, understood: 1 });
        b.yesterday = { ...b.yesterday, studyMinutes: 0, conceptsUnderstood: 0 };
        expect(briefingStudyRecap(b)).toBeNull();
    });
});

/**
 * Second Brain in the morning: a week that closed unread, and what the person is drifting
 * from. The server sends the field only to an account that uses Second Brain and only when
 * there is something in it.
 */
describe('Second Brain in the briefing', () => {
    const quiet = {
        yesterday: {
            date: '2026-09-12', hadRoutine: false, complete: false, doneCount: 0,
            skippedCount: 0, xpEarned: 0, openItems: [], focusCycles: 0, moodLevel: null,
        },
        today: {
            scheduledItemCount: 0, scheduledToday: false, currentStreak: 0,
            bestStreak: 0, goalsApproaching: [], recovery: null, goalsAhead: [],
        },
    };
    const goneQuiet = {
        kind: 'GONE_QUIET' as const, subjectType: null, subjectId: null, name: null,
        asked: null, checked: null, daysRemaining: null, days: 4,
    };

    /** Mirrors the server's worthShowing, which is also true when this field is not null. */
    it('opens the dialog on an unread review alone, and on drift alone', () => {
        const unread = briefing({ ...quiet, secondBrain: { reviewWeekStart: '2026-09-07', drift: [] } });
        const drifting = briefing({ ...quiet, secondBrain: { reviewWeekStart: null, drift: [goneQuiet] } });
        expect(shouldOpenBriefing({ briefing: unread })).toBe(true);
        expect(shouldOpenBriefing({ briefing: drifting })).toBe(true);
    });

    it('stays closed for an account with nothing from Second Brain and nothing else', () => {
        expect(shouldOpenBriefing({ briefing: briefing({ ...quiet, secondBrain: null }) })).toBe(false);
        // A server from before the weekly review sends no such field.
        expect(shouldOpenBriefing({ briefing: briefing(quiet) })).toBe(false);
        // An empty shell says nothing, so it does not earn a dialog either.
        expect(
            shouldOpenBriefing({ briefing: briefing({ ...quiet, secondBrain: { reviewWeekStart: null, drift: [] } }) }),
        ).toBe(false);
    });

    it('hands the section what to show, or null when it should not render', () => {
        expect(briefingSecondBrain(briefing())).toBeNull();
        expect(briefingSecondBrain(briefing({ secondBrain: null }))).toBeNull();
        expect(briefingSecondBrain(briefing({ secondBrain: { reviewWeekStart: null, drift: [] } }))).toBeNull();
        expect(briefingSecondBrain(briefing({ secondBrain: { reviewWeekStart: '2026-09-07', drift: [] } }))).toEqual({
            reviewWeekStart: '2026-09-07',
            drift: [],
        });
        expect(briefingSecondBrain(briefing({ secondBrain: { reviewWeekStart: null, drift: [goneQuiet] } }))).toEqual({
            reviewWeekStart: null,
            drift: [goneQuiet],
        });
    });

    /** Read off the wire, so a half-formed field must not throw through the dashboard. */
    it('reads a field with no drift list as none', () => {
        const halfFormed = briefing({ secondBrain: { reviewWeekStart: '2026-09-07' } as never });
        expect(briefingSecondBrain(halfFormed)).toEqual({ reviewWeekStart: '2026-09-07', drift: [] });
        expect(shouldOpenBriefing({ briefing: briefing({ ...quiet, secondBrain: { reviewWeekStart: '2026-09-07' } as never }) })).toBe(true);
    });
});
