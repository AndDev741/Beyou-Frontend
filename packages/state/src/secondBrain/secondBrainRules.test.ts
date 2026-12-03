import {
    SECOND_BRAIN_DRIFT_KINDS,
    SECOND_BRAIN_PATTERN_KINDS,
    type SecondBrainArea,
    type SecondBrainDriftItem,
    type SecondBrainMemoryGroup,
    type SecondBrainMemorySubject,
    type SecondBrainNote,
    type SecondBrainOverview,
    type SecondBrainPattern,
    type SecondBrainReviewArea,
    type SecondBrainWeeklyReview,
} from '@beyou/types/secondBrain/secondBrain';
import {
    SECOND_BRAIN_MEMORY_OTHER_GROUP,
    SECOND_BRAIN_PATTERN,
    SECOND_BRAIN_QUESTION_LABEL,
    SECOND_BRAIN_REFILL_EVERY_MS,
    SECOND_BRAIN_REVIEW_WRITE_EVERY_MS,
    canActOnAnswer,
    secondBrainAiInUse,
    secondBrainAnswerLeftNotes,
    secondBrainAreaEnds,
    secondBrainDayName,
    secondBrainDayPercent,
    secondBrainDriftDraft,
    secondBrainDriftKey,
    secondBrainDriftMessage,
    secondBrainFactOriginLabel,
    secondBrainGroupHeading,
    secondBrainIntentionIsOpen,
    secondBrainLastClosedWeek,
    secondBrainMemoryWithNote,
    secondBrainMemoryWithoutNote,
    secondBrainNoteCount,
    secondBrainNoteDate,
    secondBrainNoteOriginLabel,
    secondBrainOverviewIsFresh,
    secondBrainOverviewLanded,
    secondBrainPageDefaults,
    secondBrainPatternDraft,
    secondBrainPatternKey,
    secondBrainPatternMessage,
    secondBrainRefillIsDue,
    secondBrainReviewDayMessage,
    secondBrainReviewDelta,
    secondBrainReviewGoalBehindMessage,
    secondBrainReviewHistory,
    secondBrainReviewMoodMessage,
    secondBrainReviewMovedAreas,
    secondBrainReviewNeedsSeen,
    secondBrainReviewOpenCount,
    secondBrainReviewWriteIsDue,
    secondBrainSourceEnabled,
    secondBrainSubjectKey,
    secondBrainSubjectLabel,
    secondBrainWeekLabel,
    secondBrainWeekMessage,
    secondBrainWeekRange,
    secondBrainWeekdayName,
    secondBrainWeeksHaveData,
} from './secondBrainRules';

const area = (categoryId: string, percent: number | null): SecondBrainArea => ({
    categoryId,
    name: categoryId,
    iconId: null,
    asked: 10,
    checked: percent == null ? 0 : Math.round(percent / 10),
    percent,
});

describe('secondBrainAreaEnds', () => {
    it('names the first and the last category that have a percentage', () => {
        expect(secondBrainAreaEnds([area('health', 83), area('work', 50), area('study', 30), area('new', null)]))
            .toEqual({ strongestId: 'health', weakestId: 'study' });
    });

    /** One category, or every category level, has no two ends to tell apart. */
    it('names nothing without two different ends', () => {
        expect(secondBrainAreaEnds([area('health', 83)])).toBeNull();
        expect(secondBrainAreaEnds([area('health', 0), area('work', 0)])).toBeNull();
        expect(secondBrainAreaEnds([area('health', 60), area('new', null)])).toBeNull();
        expect(secondBrainAreaEnds([])).toBeNull();
    });
});

describe('secondBrainRefillIsDue', () => {
    const now = 1_800_000_000_000;

    it('always asks for an empty list, however recently it asked', () => {
        expect(secondBrainRefillIsDue(0, now - 1000, now)).toBe(true);
    });

    it('never asks for a full list', () => {
        expect(secondBrainRefillIsDue(5, null, now)).toBe(false);
    });

    it('asks again only after the pause', () => {
        expect(secondBrainRefillIsDue(2, null, now)).toBe(true);
        expect(secondBrainRefillIsDue(2, now - SECOND_BRAIN_REFILL_EVERY_MS, now)).toBe(false);
        expect(secondBrainRefillIsDue(2, now - SECOND_BRAIN_REFILL_EVERY_MS - 1, now)).toBe(true);
    });
});

describe('answers and sources', () => {
    /** A profile answer is the fact itself. The others may call for something done in the app. */
    it('hands check-ins, follow-ups and drift answers to the assistant', () => {
        expect(canActOnAnswer('CHECK_IN')).toBe(true);
        expect(canActOnAnswer('FOLLOW_UP')).toBe(true);
        // "I stopped because the gym closed" usually ends in a habit to move or drop.
        expect(canActOnAnswer('DRIFT')).toBe(true);
        expect(canActOnAnswer('PROFILE_OBJECTIVES')).toBe(false);
        expect(canActOnAnswer('PROFILE_LIKES')).toBe(false);
        expect(canActOnAnswer('PROFILE_ABOUT')).toBe(false);
    });

    it('reads a source the list does not carry as off', () => {
        const sources = [{ source: 'GOALS' as const, enabled: true }, { source: 'CALENDAR' as const, enabled: false }];
        expect(secondBrainSourceEnabled(sources, 'GOALS')).toBe(true);
        expect(secondBrainSourceEnabled(sources, 'CALENDAR')).toBe(false);
        expect(secondBrainSourceEnabled(sources, 'IDEAS')).toBe(false);
    });
});

describe('the questions about something new', () => {
    /** Asked why a thing started, the answer is a note, not something to do in the app. */
    it('never offers a new-thing answer to the assistant', () => {
        expect(canActOnAnswer('NEW_THING')).toBe(false);
    });

    it('has a label of its own', () => {
        expect(SECOND_BRAIN_QUESTION_LABEL.NEW_THING).toBe('SecondBrainQuestionKindNewThing');
    });
});

describe('where a line came from', () => {
    it('labels every profile origin but the one the person typed', () => {
        expect(secondBrainFactOriginLabel('USER')).toBeNull();
        expect(secondBrainFactOriginLabel('ANSWER')).toBe('SecondBrainFactFromAnswer');
        expect(secondBrainFactOriginLabel('ASSISTANT')).toBe('SecondBrainFromAssistant');
        expect(secondBrainFactOriginLabel('OLD_NOTE')).toBe('SecondBrainFactFromOldNote');
    });

    /** In a timeline that mixes the three, a note with no label would read as "unknown". */
    it('labels every note origin, the person typing included', () => {
        expect(secondBrainNoteOriginLabel('USER')).toBe('SecondBrainNoteFromYou');
        expect(secondBrainNoteOriginLabel('ANSWER')).toBe('SecondBrainFactFromAnswer');
        expect(secondBrainNoteOriginLabel('ASSISTANT')).toBe('SecondBrainFromAssistant');
    });

    /** A newer server adding an origin must not put a raw key on the page. */
    it('says nothing about an origin it does not know', () => {
        expect(secondBrainFactOriginLabel('IMPORTED' as never)).toBeNull();
        expect(secondBrainNoteOriginLabel('IMPORTED' as never)).toBeNull();
    });
});

describe('the memory block', () => {
    const note = (id: string, text = id): SecondBrainNote => ({
        id,
        text,
        origin: 'ANSWER',
        subjectName: 'Gym',
        createdAt: '2026-11-21T10:00:00Z',
        updatedAt: '2026-11-21T10:00:00Z',
    });
    const subject = (patch: Partial<SecondBrainMemorySubject>): SecondBrainMemorySubject => ({
        type: 'HABIT',
        id: 'h1',
        name: 'Gym',
        iconId: null,
        formerType: null,
        notes: [],
        ...patch,
    });
    const memory = (): SecondBrainMemoryGroup[] => [
        {
            categoryId: 'c1',
            categoryName: 'Health',
            categoryIconId: null,
            subjects: [
                subject({ type: 'CATEGORY', id: 'c1', name: 'Health', notes: [note('n1')] }),
                subject({ notes: [note('n2'), note('n3')] }),
            ],
        },
        {
            categoryId: null,
            categoryName: null,
            categoryIconId: null,
            subjects: [subject({ type: 'ROUTINE', id: 'r1', name: 'Morning', notes: [note('n4')] })],
        },
    ];

    it('tags a thing that was deleted with what it was', () => {
        expect(secondBrainSubjectLabel({ type: 'CATEGORY', formerType: 'HABIT' })).toEqual({
            key: 'SecondBrainSubjectDeletedHabit',
            deleted: true,
        });
        expect(secondBrainSubjectLabel({ type: 'LOOSE', formerType: 'ROUTINE' })).toEqual({
            key: 'SecondBrainSubjectDeletedRoutine',
            deleted: true,
        });
        expect(secondBrainSubjectLabel({ type: 'CATEGORY', formerType: 'GOAL' })?.key).toBe(
            'SecondBrainSubjectDeletedGoal',
        );
    });

    /** A deleted category's notes have nowhere to go and no former type to name. */
    it('still tags a loose subject as deleted when it does not say what it was', () => {
        expect(secondBrainSubjectLabel({ type: 'LOOSE', formerType: null })).toEqual({
            key: 'SecondBrainSubjectDeleted',
            deleted: true,
        });
    });

    it('names the kind of a thing that still exists', () => {
        expect(secondBrainSubjectLabel({ type: 'HABIT', formerType: null })).toEqual({
            key: 'SecondBrainSubjectHabit',
            deleted: false,
        });
        expect(secondBrainSubjectLabel({ type: 'CATEGORY', formerType: null })?.key).toBe('SecondBrainSubjectCategory');
    });

    it('heads a group with its category, and the rest with the shared label', () => {
        const [health, rest] = memory();
        expect(secondBrainGroupHeading(health)).toEqual({ name: 'Health' });
        expect(secondBrainGroupHeading(rest)).toEqual({ key: SECOND_BRAIN_MEMORY_OTHER_GROUP });
    });

    /** A category's own notes and the notes a deleted habit left on it share the category id. */
    it('keeps a category apart from the deleted thing filed under it', () => {
        const own = subject({ type: 'CATEGORY', id: 'c1', name: 'Health' });
        const moved = subject({ type: 'CATEGORY', id: 'c1', name: 'Gym', formerType: 'HABIT' });
        expect(secondBrainSubjectKey(own)).not.toBe(secondBrainSubjectKey(moved));
    });

    it('counts every note', () => {
        expect(secondBrainNoteCount(memory())).toBe(4);
        expect(secondBrainNoteCount([])).toBe(0);
    });

    it('puts an edited note back in its place', () => {
        const edited = { ...note('n2', 'Rain stops me'), origin: 'ASSISTANT' as const };
        const next = secondBrainMemoryWithNote(memory(), edited);
        expect(next[0].subjects[1].notes.map((item) => item.text)).toEqual(['Rain stops me', 'n3']);
        expect(next[0].subjects[1].notes[0].origin).toBe('ASSISTANT');
        expect(next[1]).toEqual(memory()[1]);
    });

    /** The server sends no empty subject and no empty group, so the page should not keep one. */
    it('drops a subject and a group once their last note is deleted', () => {
        let next = secondBrainMemoryWithoutNote(memory(), 'n2');
        expect(next[0].subjects[1].notes.map((item) => item.id)).toEqual(['n3']);

        next = secondBrainMemoryWithoutNote(next, 'n3');
        expect(next[0].subjects).toHaveLength(1);

        next = secondBrainMemoryWithoutNote(next, 'n4');
        expect(next).toHaveLength(1);
        expect(next[0].categoryId).toBe('c1');
    });

    it('reads the page again only when an answer left notes', () => {
        expect(secondBrainAnswerLeftNotes({ notes: [note('n9')] })).toBe(true);
        expect(secondBrainAnswerLeftNotes({ notes: [] })).toBe(false);
        // A server older than the notes sends no such field.
        expect(secondBrainAnswerLeftNotes({} as never)).toBe(false);
    });

    it('writes a note date in the reader language, and nothing for a date it cannot read', () => {
        expect(secondBrainNoteDate('2026-11-21T10:00:00Z', 'en')).toMatch(/2026/);
        expect(secondBrainNoteDate('2026-11-21T10:00:00Z', 'pt')).toMatch(/nov/i);
        expect(secondBrainNoteDate('not a date', 'en')).toBe('');
    });
});

const pattern = (patch: Partial<SecondBrainPattern>): SecondBrainPattern => ({
    kind: 'FALLING',
    subjectType: 'HABIT',
    subjectId: 'h1',
    name: 'Gym',
    weekday: null,
    asked: null,
    missed: null,
    skipped: null,
    fromPercent: null,
    toPercent: null,
    weeks: null,
    ...patch,
});

/** One well-formed pattern of every kind, as the wire contract writes them. */
const PATTERNS: Record<SecondBrainPattern['kind'], SecondBrainPattern> = {
    WEEKDAY_MISS: pattern({ kind: 'WEEKDAY_MISS', weekday: 1, asked: 6, missed: 5 }),
    FALLING: pattern({ kind: 'FALLING', fromPercent: 80, toPercent: 45 }),
    RISING: pattern({ kind: 'RISING', fromPercent: 40, toPercent: 75 }),
    OFTEN_SKIPPED: pattern({ kind: 'OFTEN_SKIPPED', asked: 8, skipped: 6 }),
    LONG_STEADY: pattern({ kind: 'LONG_STEADY', weeks: 6 }),
    AREA_FALLING: pattern({ kind: 'AREA_FALLING', subjectType: 'CATEGORY', subjectId: 'c1', name: 'Health', fromPercent: 80, toPercent: 55 }),
    AREA_RISING: pattern({ kind: 'AREA_RISING', subjectType: 'CATEGORY', subjectId: 'c1', name: 'Health', fromPercent: 50, toPercent: 75 }),
    MOOD_LINK: pattern({ kind: 'MOOD_LINK', subjectType: null, subjectId: null, name: null, fromPercent: 40, toPercent: 85 }),
};

describe('patterns in words', () => {
    it('says each kind with its own sentence and its own numbers', () => {
        expect(secondBrainPatternMessage(PATTERNS.WEEKDAY_MISS)).toEqual({
            key: 'SecondBrainPatternWeekdayMiss1',
            params: { name: 'Gym', missed: 5, asked: 6 },
        });
        expect(secondBrainPatternMessage(PATTERNS.FALLING)).toEqual({
            key: 'SecondBrainPatternFalling',
            params: { name: 'Gym', from: 80, to: 45 },
        });
        expect(secondBrainPatternMessage(PATTERNS.RISING)).toEqual({
            key: 'SecondBrainPatternRising',
            params: { name: 'Gym', from: 40, to: 75 },
        });
        expect(secondBrainPatternMessage(PATTERNS.OFTEN_SKIPPED)).toEqual({
            key: 'SecondBrainPatternOftenSkipped',
            params: { name: 'Gym', skipped: 6, asked: 8 },
        });
        expect(secondBrainPatternMessage(PATTERNS.LONG_STEADY)).toEqual({
            key: 'SecondBrainPatternLongSteady',
            params: { name: 'Gym', weeks: 6 },
        });
        expect(secondBrainPatternMessage(PATTERNS.AREA_FALLING)).toEqual({
            key: 'SecondBrainPatternAreaFalling',
            params: { name: 'Health', from: 80, to: 55 },
        });
        expect(secondBrainPatternMessage(PATTERNS.AREA_RISING)).toEqual({
            key: 'SecondBrainPatternAreaRising',
            params: { name: 'Health', from: 50, to: 75 },
        });
        // About the whole routine, so it names nothing.
        expect(secondBrainPatternMessage(PATTERNS.MOOD_LINK)).toEqual({
            key: 'SecondBrainPatternMoodLink',
            params: { from: 40, to: 85 },
        });
    });

    /** Portuguese words the sentence around each weekday differently, so each has its own key. */
    it('has a sentence per weekday, Monday 1 to Sunday 7', () => {
        const keys = [1, 2, 3, 4, 5, 6, 7].map(
            (weekday) => secondBrainPatternMessage(pattern({ kind: 'WEEKDAY_MISS', weekday, asked: 4, missed: 3 }))?.key,
        );
        expect(keys).toEqual([1, 2, 3, 4, 5, 6, 7].map((weekday) => `SecondBrainPatternWeekdayMiss${weekday}`));
    });

    it('hands every kind to the assistant with the same numbers, in the draft sentence', () => {
        for (const kind of SECOND_BRAIN_PATTERN_KINDS) {
            const said = secondBrainPatternMessage(PATTERNS[kind]);
            const draft = secondBrainPatternDraft(PATTERNS[kind]);
            expect(draft?.params).toEqual(said?.params);
            expect(draft?.key).not.toBe(said?.key);
            expect(draft?.key).toContain('Draft');
        }
        expect(secondBrainPatternDraft(PATTERNS.WEEKDAY_MISS)?.key).toBe('SecondBrainPatternWeekdayMissDraft1');
        expect(secondBrainPatternDraft(PATTERNS.MOOD_LINK)?.key).toBe('SecondBrainPatternMoodLinkDraft');
    });

    /** A sentence with a hole in it is worse than no sentence, and so is a raw key on the page. */
    it('says nothing for a kind it does not know or a pattern missing its numbers', () => {
        expect(secondBrainPatternMessage(pattern({ kind: 'SEASONAL' as never }))).toBeNull();
        expect(secondBrainPatternDraft(pattern({ kind: 'SEASONAL' as never }))).toBeNull();
        expect(secondBrainPatternMessage(pattern({ kind: 'WEEKDAY_MISS', weekday: 8, asked: 4, missed: 3 }))).toBeNull();
        expect(secondBrainPatternMessage(pattern({ kind: 'WEEKDAY_MISS', weekday: null, asked: 4, missed: 3 }))).toBeNull();
        expect(secondBrainPatternMessage(pattern({ kind: 'FALLING', fromPercent: 80 }))).toBeNull();
        expect(secondBrainPatternMessage(pattern({ kind: 'RISING', name: null, fromPercent: 1, toPercent: 2 }))).toBeNull();
        expect(secondBrainPatternMessage(pattern({ kind: 'OFTEN_SKIPPED', asked: 8 }))).toBeNull();
        expect(secondBrainPatternMessage(pattern({ kind: 'LONG_STEADY' }))).toBeNull();
        expect(secondBrainPatternMessage(pattern({ kind: 'AREA_FALLING', toPercent: 20 }))).toBeNull();
        expect(secondBrainPatternMessage(pattern({ kind: 'MOOD_LINK', name: null }))).toBeNull();
    });

    it('labels every kind, and colours the ones getting worse apart from the ones holding', () => {
        expect(Object.keys(SECOND_BRAIN_PATTERN).sort()).toEqual([...SECOND_BRAIN_PATTERN_KINDS].sort());
        expect(SECOND_BRAIN_PATTERN.WEEKDAY_MISS.tone).toBe('flame');
        expect(SECOND_BRAIN_PATTERN.FALLING.tone).toBe('flame');
        expect(SECOND_BRAIN_PATTERN.OFTEN_SKIPPED.tone).toBe('flame');
        expect(SECOND_BRAIN_PATTERN.AREA_FALLING.tone).toBe('flame');
        expect(SECOND_BRAIN_PATTERN.RISING.tone).toBe('ok');
        expect(SECOND_BRAIN_PATTERN.AREA_RISING.tone).toBe('ok');
        expect(SECOND_BRAIN_PATTERN.LONG_STEADY.tone).toBe('ok');
        expect(SECOND_BRAIN_PATTERN.MOOD_LINK.tone).toBe('neutral');
    });

    it('keys a pattern by kind and subject, falling back to the name when the thing is gone', () => {
        expect(secondBrainPatternKey(PATTERNS.WEEKDAY_MISS)).toBe('WEEKDAY_MISS:HABIT:h1:1');
        expect(secondBrainPatternKey(pattern({ kind: 'FALLING', subjectId: null, name: 'Old habit' }))).toBe('FALLING:HABIT:Old habit:');
        expect(secondBrainPatternKey(PATTERNS.MOOD_LINK)).toBe('MOOD_LINK:::');
    });
});

const drift = (patch: Partial<SecondBrainDriftItem>): SecondBrainDriftItem => ({
    kind: 'HABIT_SLIPPING',
    subjectType: 'HABIT',
    subjectId: 'h1',
    name: 'Gym',
    asked: null,
    checked: null,
    daysRemaining: null,
    days: null,
    ...patch,
});

const DRIFT: Record<SecondBrainDriftItem['kind'], SecondBrainDriftItem> = {
    GONE_QUIET: drift({ kind: 'GONE_QUIET', subjectType: null, subjectId: null, name: null, days: 4 }),
    HABIT_SLIPPING: drift({ kind: 'HABIT_SLIPPING', asked: 5, checked: 1 }),
    GOAL_BEHIND: drift({ kind: 'GOAL_BEHIND', subjectType: 'GOAL', subjectId: 'g1', name: 'Save 5000', daysRemaining: 12 }),
};

describe('drift in words', () => {
    it('says each kind with its own sentence', () => {
        expect(secondBrainDriftMessage(DRIFT.GONE_QUIET)).toEqual({ key: 'SecondBrainDriftGoneQuiet', params: { days: 4 } });
        expect(secondBrainDriftMessage(DRIFT.HABIT_SLIPPING)).toEqual({
            key: 'SecondBrainDriftHabit',
            params: { name: 'Gym', checked: 1, asked: 5 },
        });
        expect(secondBrainDriftMessage(DRIFT.GOAL_BEHIND)).toEqual({
            key: 'SecondBrainDriftGoalBehind',
            params: { name: 'Save 5000', count: 12 },
        });
    });

    /** "0 days left" and "-3 days left" are both true and both read like a bug. */
    it('words a goal ending today and one past its date on their own', () => {
        expect(secondBrainDriftMessage(drift({ kind: 'GOAL_BEHIND', name: 'Save 5000', daysRemaining: 0 }))).toEqual({
            key: 'SecondBrainDriftGoalBehindToday',
            params: { name: 'Save 5000' },
        });
        expect(secondBrainDriftMessage(drift({ kind: 'GOAL_BEHIND', name: 'Save 5000', daysRemaining: -3 }))).toEqual({
            key: 'SecondBrainDriftGoalOverdue',
            params: { name: 'Save 5000', count: 3 },
        });
        expect(secondBrainDriftMessage(drift({ kind: 'GOAL_BEHIND', name: 'Save 5000', daysRemaining: 1 }))).toEqual({
            key: 'SecondBrainDriftGoalBehind',
            params: { name: 'Save 5000', count: 1 },
        });
    });

    /** "0 of the last 5 times" is a table talking. */
    it('says a habit not done once in its own words', () => {
        const none = drift({ kind: 'HABIT_SLIPPING', asked: 5, checked: 0 });
        expect(secondBrainDriftMessage(none)).toEqual({ key: 'SecondBrainDriftHabitNone', params: { name: 'Gym', asked: 5 } });
        expect(secondBrainDriftDraft(none)).toEqual({ key: 'SecondBrainDriftHabitNoneDraft', params: { name: 'Gym', asked: 5 } });
    });

    it('hands every kind to the assistant with the same numbers, in the draft sentence', () => {
        for (const kind of SECOND_BRAIN_DRIFT_KINDS) {
            const said = secondBrainDriftMessage(DRIFT[kind]);
            const draft = secondBrainDriftDraft(DRIFT[kind]);
            expect(draft?.params).toEqual(said?.params);
            expect(draft?.key).toBe(`${said?.key}Draft`);
        }
        expect(secondBrainDriftDraft(drift({ kind: 'GOAL_BEHIND', name: 'Save 5000', daysRemaining: 0 }))?.key).toBe(
            'SecondBrainDriftGoalBehindTodayDraft',
        );
        expect(secondBrainDriftDraft(drift({ kind: 'GOAL_BEHIND', name: 'Save 5000', daysRemaining: -3 }))?.key).toBe(
            'SecondBrainDriftGoalOverdueDraft',
        );
    });

    it('says nothing for a kind it does not know or an item missing its numbers', () => {
        expect(secondBrainDriftMessage(drift({ kind: 'TASK_PILE' as never }))).toBeNull();
        expect(secondBrainDriftDraft(drift({ kind: 'TASK_PILE' as never }))).toBeNull();
        expect(secondBrainDriftMessage(drift({ kind: 'GONE_QUIET', name: null }))).toBeNull();
        expect(secondBrainDriftMessage(drift({ kind: 'HABIT_SLIPPING', asked: 5 }))).toBeNull();
        expect(secondBrainDriftMessage(drift({ kind: 'HABIT_SLIPPING', name: null, asked: 5, checked: 1 }))).toBeNull();
        expect(secondBrainDriftMessage(drift({ kind: 'GOAL_BEHIND', name: 'Save 5000' }))).toBeNull();
    });

    it('keys an item by kind and subject', () => {
        expect(secondBrainDriftKey(DRIFT.GONE_QUIET)).toBe('GONE_QUIET:');
        expect(secondBrainDriftKey(DRIFT.HABIT_SLIPPING)).toBe('HABIT_SLIPPING:h1');
    });
});

describe('weekdays, weeks and days', () => {
    it('names an ISO weekday in the reader\'s language, Monday first', () => {
        expect(secondBrainWeekdayName(1, 'en')).toBe('Monday');
        expect(secondBrainWeekdayName(7, 'en')).toBe('Sunday');
        expect(secondBrainWeekdayName(1, 'pt-BR')).toBe('segunda-feira');
        expect(secondBrainWeekdayName(6, 'pt-BR')).toBe('sábado');
        expect(secondBrainWeekdayName(3, 'en', 'short')).toBe('Wed');
    });

    it('names nothing for a number that is not a weekday', () => {
        expect(secondBrainWeekdayName(0, 'en')).toBe('');
        expect(secondBrainWeekdayName(8, 'en')).toBe('');
        expect(secondBrainWeekdayName(1.5, 'en')).toBe('');
    });

    /** A calendar date has no time zone. 23 November 2026 is a Monday wherever it is read. */
    it('reads a calendar date as that day, not the evening before', () => {
        expect(secondBrainDayName('2026-11-23', 'en')).toBe('Monday');
        expect(secondBrainDayName('2026-11-29', 'en')).toBe('Sunday');
        expect(secondBrainDayName('2026-11-23', 'pt-BR', 'short')).toMatch(/^seg/);
        expect(secondBrainDayName('not a date', 'en')).toBe('');
        expect(secondBrainWeekLabel('2026-11-23', 'en')).toBe('Nov 23');
        expect(secondBrainWeekLabel('', 'en')).toBe('');
    });

    it('labels a reviewed week by its two ends, joined by a translated word', () => {
        expect(secondBrainWeekRange('2026-11-23', '2026-11-29', 'en')).toEqual({
            key: 'SecondBrainReviewWeekRange',
            params: { from: 'Nov 23', to: 'Nov 29' },
        });
        const pt = secondBrainWeekRange('2026-11-23', '2026-11-29', 'pt-BR');
        expect(pt?.params?.from).toMatch(/^23 de nov/);
        expect(secondBrainWeekRange('2026-11-23', 'soon', 'en')).toBeNull();
    });

    it('falls back to the device language for a locale it cannot use', () => {
        expect(secondBrainWeekdayName(1, 'not_a_locale')).not.toBe('');
        expect(secondBrainWeekLabel('2026-11-23', 'not_a_locale')).not.toBe('');
    });

    it('says a week of the eight-week line in words, a week with nothing asked included', () => {
        expect(secondBrainWeekMessage({ weekStart: '2026-10-05', percent: 72 }, 'en')).toEqual({
            key: 'SecondBrainPatternWeek',
            params: { week: 'Oct 5', percent: 72 },
        });
        expect(secondBrainWeekMessage({ weekStart: '2026-10-12', percent: null }, 'en')).toEqual({
            key: 'SecondBrainPatternWeekEmpty',
            params: { week: 'Oct 12' },
        });
        // Zero is a week where nothing got done, which is not a week with nothing asked.
        expect(secondBrainWeekMessage({ weekStart: '2026-10-19', percent: 0 }, 'en').key).toBe('SecondBrainPatternWeek');
    });

    /** A new account's eight weeks all have nothing asked, and eight empty bars would read as failure. */
    it('draws the eight-week line only when some week has a percentage', () => {
        expect(secondBrainWeeksHaveData([{ weekStart: '2026-10-05', percent: null }, { weekStart: '2026-10-12', percent: 0 }])).toBe(true);
        expect(secondBrainWeeksHaveData([{ weekStart: '2026-10-05', percent: null }])).toBe(false);
        expect(secondBrainWeeksHaveData([])).toBe(false);
        expect(secondBrainWeeksHaveData(undefined)).toBe(false);
    });

    it('measures a day with skips out of both sides', () => {
        expect(secondBrainDayPercent({ asked: 6, checked: 5, skipped: 0 })).toBe(83);
        expect(secondBrainDayPercent({ asked: 6, checked: 2, skipped: 2 })).toBe(50);
        expect(secondBrainDayPercent({ asked: 0, checked: 0, skipped: 0 })).toBeNull();
        // Everything skipped leaves nothing to divide by.
        expect(secondBrainDayPercent({ asked: 3, checked: 0, skipped: 3 })).toBeNull();
        expect(secondBrainDayPercent({ asked: 2, checked: 0, skipped: 0 })).toBe(0);
    });

    it('says a day in words for whoever cannot see its bar', () => {
        expect(secondBrainReviewDayMessage({ asked: 6, checked: 2, skipped: 2 }, 'Monday')).toEqual({
            key: 'SecondBrainReviewDay',
            params: { day: 'Monday', checked: 2, asked: 4 },
        });
        expect(secondBrainReviewDayMessage({ asked: 0, checked: 0, skipped: 0 }, 'Sunday')).toEqual({
            key: 'SecondBrainReviewDayEmpty',
            params: { day: 'Sunday' },
        });
    });
});

const review = (patch: Partial<SecondBrainWeeklyReview> = {}): SecondBrainWeeklyReview => ({
    id: 'r2',
    weekStart: '2026-11-23',
    weekEnd: '2026-11-29',
    routine: null,
    goals: null,
    areas: [],
    mood: null,
    text: null,
    intention: null,
    previousIntention: null,
    seenAt: null,
    createdAt: '2026-11-30T11:00:04Z',
    ...patch,
});

describe('the weekly review', () => {
    it('compares the week with the one before in the routine block\'s own words', () => {
        expect(secondBrainReviewDelta({ percent: 81, previousPercent: 74 })).toEqual({
            key: 'SecondBrainRoutineUp',
            params: { points: 7 },
            direction: 'up',
        });
        expect(secondBrainReviewDelta({ percent: 60, previousPercent: 74 })).toEqual({
            key: 'SecondBrainRoutineDown',
            params: { points: 14 },
            direction: 'down',
        });
        expect(secondBrainReviewDelta({ percent: 74, previousPercent: 74 })).toEqual({
            key: 'SecondBrainRoutineSame',
            direction: 'same',
        });
        expect(secondBrainReviewDelta({ percent: 81, previousPercent: null })).toBeNull();
        expect(secondBrainReviewDelta({ percent: null, previousPercent: 74 })).toBeNull();
    });

    it('counts what was left open, never below zero', () => {
        expect(secondBrainReviewOpenCount({ asked: 41, checked: 30, skipped: 4 })).toBe(7);
        expect(secondBrainReviewOpenCount({ asked: 3, checked: 3, skipped: 1 })).toBe(0);
    });

    it('keeps only the categories that moved, in the order the server sent them', () => {
        const area = (categoryId: string, percent: number, previousPercent: number | null): SecondBrainReviewArea => ({
            categoryId,
            name: categoryId,
            iconId: null,
            percent,
            previousPercent,
        });
        const moved = secondBrainReviewMovedAreas([
            area('health', 60, 80),
            area('new', 50, null),
            area('level', 70, 70),
            area('study', 90, 75),
        ]);
        expect(moved.map((item) => item.categoryId)).toEqual(['health', 'study']);
        expect(secondBrainReviewMovedAreas(undefined as never)).toEqual([]);
    });

    it('says a goal that was behind in the past tense, by where its date stood', () => {
        expect(secondBrainReviewGoalBehindMessage({ name: 'Save 5000', daysRemaining: 12 })).toEqual({
            key: 'SecondBrainReviewGoalBehind',
            params: { name: 'Save 5000', count: 12 },
        });
        expect(secondBrainReviewGoalBehindMessage({ name: 'Save 5000', daysRemaining: 0 }).key).toBe('SecondBrainReviewGoalBehindToday');
        expect(secondBrainReviewGoalBehindMessage({ name: 'Save 5000', daysRemaining: -2 })).toEqual({
            key: 'SecondBrainReviewGoalOverdue',
            params: { name: 'Save 5000', count: 2 },
        });
    });

    it('says the mood with the app\'s own number format, against the week before when there is one', () => {
        const comma = (value: number) => String(value).replace('.', ',');
        expect(secondBrainReviewMoodMessage({ average: 3.8, previousAverage: 3.2, daysLogged: 5 }, comma)).toEqual({
            key: 'SecondBrainReviewMoodAgainst',
            params: { average: '3,8', count: 5, previous: '3,2' },
        });
        expect(secondBrainReviewMoodMessage({ average: 4, previousAverage: null, daysLogged: 1 }, comma)).toEqual({
            key: 'SecondBrainReviewMood',
            params: { average: '4', count: 1 },
        });
    });

    /** The write may end in a model call, and the server goes on saying "due" while a paragraph keeps failing. */
    describe('asking for the review to be written', () => {
        const now = 1_800_000_000_000;

        it('asks only when one is due, and once a visit', () => {
            expect(secondBrainReviewWriteIsDue(true, false, null, now)).toBe(true);
            expect(secondBrainReviewWriteIsDue(true, true, null, now)).toBe(false);
            expect(secondBrainReviewWriteIsDue(false, false, null, now)).toBe(false);
            // A server from before the weekly review sends no such field.
            expect(secondBrainReviewWriteIsDue(undefined, false, null, now)).toBe(false);
        });

        /**
         * On the phone every return to the screen is a visit. Without the hour, a week whose
         * paragraph keeps failing would spend a request of the hourly budget on each one.
         */
        it('does not ask again on a new visit within the hour of the last attempt', () => {
            expect(secondBrainReviewWriteIsDue(true, false, now - 1000, now)).toBe(false);
            expect(secondBrainReviewWriteIsDue(true, false, now - SECOND_BRAIN_REVIEW_WRITE_EVERY_MS, now)).toBe(false);
            expect(secondBrainReviewWriteIsDue(true, false, now - SECOND_BRAIN_REVIEW_WRITE_EVERY_MS - 1, now)).toBe(true);
        });

        it('lets neither the hour nor a new visit override the other', () => {
            // An hour has passed and this visit already asked: a page left open stays quiet.
            expect(secondBrainReviewWriteIsDue(true, true, now - SECOND_BRAIN_REVIEW_WRITE_EVERY_MS - 1, now)).toBe(false);
            // An hour has passed and nothing is due: there is nothing to ask for.
            expect(secondBrainReviewWriteIsDue(false, false, now - SECOND_BRAIN_REVIEW_WRITE_EVERY_MS - 1, now)).toBe(false);
        });

        it('waits the same hour the question refill waits', () => {
            expect(SECOND_BRAIN_REVIEW_WRITE_EVERY_MS).toBe(60 * 60 * 1000);
        });
    });

    it('reports a review as seen once: never when it already was, or this visit already said so', () => {
        expect(secondBrainReviewNeedsSeen(review(), new Set())).toBe(true);
        expect(secondBrainReviewNeedsSeen(review(), new Set(['r2']))).toBe(false);
        expect(secondBrainReviewNeedsSeen(review({ seenAt: '2026-11-30T12:00:00Z' }), new Set())).toBe(false);
        expect(secondBrainReviewNeedsSeen(null, new Set())).toBe(false);
        // An earlier week paged to is its own review, and it may be unread too.
        expect(secondBrainReviewNeedsSeen(review({ id: 'r1' }), new Set(['r2']))).toBe(true);
    });

    it('takes an intention on the newest review only', () => {
        expect(secondBrainIntentionIsOpen(review(), 'r2')).toBe(true);
        expect(secondBrainIntentionIsOpen(review({ id: 'r1' }), 'r2')).toBe(false);
        expect(secondBrainIntentionIsOpen(review(), null)).toBe(false);
    });

    it('takes an intention only while the newest review is of the last closed week', () => {
        const strip = [{ weekStart: '2026-11-16' }, { weekStart: '2026-11-23' }];
        expect(secondBrainLastClosedWeek(strip)).toBe('2026-11-23');
        expect(secondBrainLastClosedWeek([])).toBeNull();
        expect(secondBrainLastClosedWeek(undefined)).toBeNull();

        expect(secondBrainIntentionIsOpen(review(), 'r2', '2026-11-23')).toBe(true);
        // A week closed since and its review is not written yet: the newest one is a week old.
        expect(secondBrainIntentionIsOpen(review(), 'r2', '2026-11-30')).toBe(false);
        // No strip on the page: the newest review stays open and the server decides.
        expect(secondBrainIntentionIsOpen(review(), 'r2', null)).toBe(true);
        expect(secondBrainIntentionIsOpen(review({ id: 'r1' }), 'r2', '2026-11-23')).toBe(false);
    });

    it('pages through the review on the page first, then the earlier ones, with no week twice', () => {
        const current = review({ intention: 'Train on Tuesday' });
        const stale = review({ intention: null });
        const older = review({ id: 'r1', weekStart: '2026-11-16', weekEnd: '2026-11-22' });
        expect(secondBrainReviewHistory(current, null)).toEqual([current]);
        // The page's own copy wins: it is the one the page has been writing to.
        expect(secondBrainReviewHistory(current, [stale, older])).toEqual([current, older]);
        expect(secondBrainReviewHistory(null, [older])).toEqual([older]);
        expect(secondBrainReviewHistory(null, null)).toEqual([]);
    });
});

describe('a page from an older server, and the AI side', () => {
    const bare = {
        insight: { text: null, verdict: null, generatedAt: null, stale: true },
        goalsAhead: [],
        routine: null,
        areas: [],
        questions: [],
        facts: [],
        sources: [],
        aiAvailable: true,
    } as unknown as SecondBrainOverview;

    it('fills in every field an older server leaves out', () => {
        expect(secondBrainPageDefaults(bare)).toMatchObject({
            memory: [],
            oldNote: [],
            review: null,
            reviewDue: false,
            weeks: [],
            patterns: [],
            drift: [],
            emailAlerts: false,
        });
    });

    it('leaves what the server did send alone', () => {
        const sent = { ...bare, reviewDue: true, emailAlerts: true, drift: [DRIFT.GONE_QUIET], review: review() };
        const page = secondBrainPageDefaults(sent);
        expect(page.reviewDue).toBe(true);
        expect(page.emailAlerts).toBe(true);
        expect(page.drift).toEqual([DRIFT.GONE_QUIET]);
        expect(page.review?.id).toBe('r2');
    });

    /** After a failed write: a fresh overview on the page means the server wrote it after all. */
    it('calls an overview fresh only when it is written and not stale', () => {
        expect(secondBrainOverviewIsFresh({ text: 'A read.', stale: false })).toBe(true);
        expect(secondBrainOverviewIsFresh({ text: 'Yesterday\'s read.', stale: true })).toBe(false);
        expect(secondBrainOverviewIsFresh({ text: null, stale: true })).toBe(false);
        expect(secondBrainOverviewIsFresh({ text: null, stale: false })).toBe(false);
        expect(secondBrainOverviewIsFresh(null)).toBe(false);
    });

    /**
     * After a failed write the page is read again. Whether what came back is the overview that
     * was asked for decides between showing it and showing the error.
     */
    describe('whether a failed overview write landed after all', () => {
        const none = { text: null, generatedAt: null, stale: true };
        const yesterday = { text: 'Old read.', generatedAt: '2026-11-30T08:00:00Z', stale: true };
        const today = { text: 'Today.', generatedAt: '2026-12-01T08:00:00Z', stale: false };
        const rewritten = { text: 'Today, again.', generatedAt: '2026-12-01T15:30:00Z', stale: false };

        it('counts a first overview that is there now', () => {
            expect(secondBrainOverviewLanded(none, today)).toBe(true);
            expect(secondBrainOverviewLanded(null, today)).toBe(true);
            expect(secondBrainOverviewLanded(undefined, today)).toBe(true);
        });

        it("counts today's overview where yesterday's was", () => {
            expect(secondBrainOverviewLanded(yesterday, today)).toBe(true);
        });

        /**
         * The case freshness alone gets wrong. Today's overview was on screen, the person asked
         * for a new one, the write failed, and the read brings the same overview back. It is
         * fresh, and it is not what was asked for.
         */
        it("does not count today's overview when it is the one that was already there", () => {
            expect(secondBrainOverviewLanded(today, today)).toBe(false);
            expect(secondBrainOverviewLanded(today, { ...today })).toBe(false);
        });

        it("counts a rewrite of today's overview by the moment it was written", () => {
            expect(secondBrainOverviewLanded(today, rewritten)).toBe(true);
        });

        it('counts nothing that is not fresh', () => {
            expect(secondBrainOverviewLanded(none, none)).toBe(false);
            expect(secondBrainOverviewLanded(yesterday, yesterday)).toBe(false);
            expect(secondBrainOverviewLanded(today, yesterday)).toBe(false);
            expect(secondBrainOverviewLanded(today, null)).toBe(false);
            expect(secondBrainOverviewLanded(null, undefined)).toBe(false);
        });
    });

    it('counts the AI side as in use while an overview exists', () => {
        expect(secondBrainAiInUse({ insight: { text: 'A read.', verdict: 'ON_COURSE', generatedAt: null, stale: true } })).toBe(true);
        expect(secondBrainAiInUse({ insight: { text: null, verdict: null, generatedAt: null, stale: true } })).toBe(false);
    });
});
