import type {
    SecondBrainAnswerResult,
    SecondBrainArea,
    SecondBrainDriftItem,
    SecondBrainFactKind,
    SecondBrainFactOrigin,
    SecondBrainFormerType,
    SecondBrainInsight,
    SecondBrainMemoryGroup,
    SecondBrainMemorySubject,
    SecondBrainNote,
    SecondBrainNoteOrigin,
    SecondBrainOverview,
    SecondBrainPage,
    SecondBrainPattern,
    SecondBrainPatternKind,
    SecondBrainQuestionKind,
    SecondBrainReviewArea,
    SecondBrainReviewDay,
    SecondBrainReviewMood,
    SecondBrainReviewRoutine,
    SecondBrainSubjectType,
    SecondBrainSource,
    SecondBrainSourceState,
    SecondBrainVerdict,
    SecondBrainWeekPoint,
    SecondBrainWeeklyReview,
} from '@beyou/types/secondBrain/secondBrain';
import { SECOND_BRAIN_OPEN_QUESTIONS_MAX } from '@beyou/types/secondBrain/secondBrain';

/**
 * The judgements the Second Brain page makes, shared by the web app and the phone app.
 *
 * Shared for the reason the briefing rules are: each of these is a small decision two apps
 * would make slightly differently within a month, and a page that calls a category "weakest"
 * on the phone and not on the web is the kind of bug nobody reports and everybody notices.
 * Everything here is pure. Storage, toasts and navigation stay in each app.
 */

/** How a verdict is drawn. Each app maps the tone to its own chip. */
export type SecondBrainVerdictTone = 'ok' | 'flame' | 'neutral';

/** Translation key and tone per verdict. Written out so a key sweep can see every one. */
export const SECOND_BRAIN_VERDICT: Record<SecondBrainVerdict, { label: string; tone: SecondBrainVerdictTone }> = {
    ON_COURSE: { label: 'SecondBrainVerdictOnCourse', tone: 'ok' },
    DRIFTING: { label: 'SecondBrainVerdictDrifting', tone: 'flame' },
    TOO_EARLY: { label: 'SecondBrainVerdictTooEarly', tone: 'neutral' },
};

/** The small label above a question, by kind. The three profile kinds share one. */
export const SECOND_BRAIN_QUESTION_LABEL: Record<SecondBrainQuestionKind, string> = {
    PROFILE_OBJECTIVES: 'SecondBrainQuestionKindProfile',
    PROFILE_LIKES: 'SecondBrainQuestionKindProfile',
    PROFILE_ABOUT: 'SecondBrainQuestionKindProfile',
    CHECK_IN: 'SecondBrainQuestionKindToday',
    FOLLOW_UP: 'SecondBrainQuestionKindFollowUp',
    NEW_THING: 'SecondBrainQuestionKindNewThing',
    DRIFT: 'SecondBrainQuestionKindDrift',
};

/** The heading over each group of profile lines. */
export const SECOND_BRAIN_FACT_TITLE: Record<SecondBrainFactKind, string> = {
    OBJECTIVE: 'SecondBrainFactObjective',
    LIKE: 'SecondBrainFactLike',
    ABOUT: 'SecondBrainFactAbout',
};

/**
 * Name and description per source. Each description says exactly what is read, because
 * "calendar" alone would leave a person guessing whether that means titles or everything.
 */
export const SECOND_BRAIN_SOURCE_TEXT: Record<SecondBrainSource, { name: string; detail: string }> = {
    ROUTINES: { name: 'SecondBrainSourceRoutines', detail: 'SecondBrainSourceRoutinesDetail' },
    GOALS: { name: 'SecondBrainSourceGoals', detail: 'SecondBrainSourceGoalsDetail' },
    MOOD: { name: 'SecondBrainSourceMood', detail: 'SecondBrainSourceMoodDetail' },
    CALENDAR: { name: 'SecondBrainSourceCalendar', detail: 'SecondBrainSourceCalendarDetail' },
    NOTEBOOK: { name: 'SecondBrainSourceNotebook', detail: 'SecondBrainSourceNotebookDetail' },
    IDEAS: { name: 'SecondBrainSourceIdeas', detail: 'SecondBrainSourceIdeasDetail' },
};

/**
 * Whether an answer can be handed to the assistant. A profile answer is the fact itself. A
 * check-in or a follow-up may call for something done in the app, and the assistant is the
 * part of Beyou that can do it. A question about something just created is answered with why
 * it started, which is a note and not a request, so it is not offered either. A question about
 * drift is offered: "I stopped because the gym closed" usually ends in a habit to move or drop.
 */
export function canActOnAnswer(kind: SecondBrainQuestionKind): boolean {
    return kind === 'CHECK_IN' || kind === 'FOLLOW_UP' || kind === 'DRIFT';
}

/** Whether a source is on. A source the list does not carry counts as off. */
export function secondBrainSourceEnabled(sources: SecondBrainSourceState[], source: SecondBrainSource): boolean {
    return sources.some((item) => item.source === source && item.enabled);
}

/**
 * Which categories get the "strongest" and "weakest" labels, or null when there are no two
 * ends to name: fewer than two categories with a percentage, or all of them level.
 *
 * Only the ends are named. Labelling every row would turn a ranking into a report card. The
 * server sends the areas sorted, so the ends are the first and the last with a percentage.
 */
export function secondBrainAreaEnds(areas: SecondBrainArea[]): { strongestId: string; weakestId: string } | null {
    const measured = areas.filter((area) => area.percent != null);
    if (measured.length < 2) return null;
    const strongest = measured[0];
    const weakest = measured[measured.length - 1];
    if (strongest.percent === weakest.percent) return null;
    return { strongestId: strongest.categoryId, weakestId: weakest.categoryId };
}

/** How long an app waits before asking the server for more questions again. */
export const SECOND_BRAIN_REFILL_EVERY_MS = 60 * 60 * 1000;

/**
 * Whether the page should ask the server to top the question list up.
 *
 * The request may end in a model call, so it sits in a costly rate tier and walking in and
 * out of the page must not turn into one each time. An empty list always asks: a person
 * looking at "no questions" should not be told to wait. A full list never does.
 *
 * @param lastRefillAt when this app last asked, in epoch milliseconds, or null if never or unknown
 */
export function secondBrainRefillIsDue(openCount: number, lastRefillAt: number | null, now: number): boolean {
    if (openCount === 0) return true;
    if (openCount >= SECOND_BRAIN_OPEN_QUESTIONS_MAX) return false;
    return lastRefillAt == null || now - lastRefillAt > SECOND_BRAIN_REFILL_EVERY_MS;
}

/** How long an app waits before asking the server to write the weekly review again. */
export const SECOND_BRAIN_REVIEW_WRITE_EVERY_MS = 60 * 60 * 1000;

/**
 * Whether the page asks the server to write the weekly review.
 *
 * Three things have to hold. The server says a review is due. This visit has not asked yet.
 * And this app has not asked within the last hour.
 *
 * The request may end in a model call and spends the hourly Second Brain budget. The server
 * goes on saying "due" for a week whose paragraph keeps failing, so a page left open would
 * ask again on every quiet read, which is what the once a visit stops. On the phone every
 * return to the screen is a visit, and there the hour is what stops a bad week from costing a
 * request on each come-back.
 *
 * @param lastWriteAt when this app last asked for the write, in epoch milliseconds, whatever
 *   came of it, or null if never or unknown
 */
export function secondBrainReviewWriteIsDue(
    reviewDue: boolean | undefined,
    askedThisVisit: boolean,
    lastWriteAt: number | null,
    now: number,
): boolean {
    if (reviewDue !== true || askedThisVisit) return false;
    return lastWriteAt == null || now - lastWriteAt > SECOND_BRAIN_REVIEW_WRITE_EVERY_MS;
}

/**
 * The small line under a profile line saying where it came from, or null for one the person
 * typed, which needs no explanation. A null for an origin this app does not know yet, too: a
 * newer server adding one should not put a raw key on the page.
 */
const FACT_ORIGIN_LABEL: Record<SecondBrainFactOrigin, string | null> = {
    USER: null,
    ANSWER: 'SecondBrainFactFromAnswer',
    ASSISTANT: 'SecondBrainFromAssistant',
    OLD_NOTE: 'SecondBrainFactFromOldNote',
};

export function secondBrainFactOriginLabel(origin: SecondBrainFactOrigin): string | null {
    return FACT_ORIGIN_LABEL[origin] ?? null;
}

/**
 * Where a note about a thing came from. Every note says so, the ones the person typed too:
 * in a timeline that mixes the three, a blank would read as "unknown".
 */
const NOTE_ORIGIN_LABEL: Record<SecondBrainNoteOrigin, string> = {
    USER: 'SecondBrainNoteFromYou',
    ANSWER: 'SecondBrainFactFromAnswer',
    ASSISTANT: 'SecondBrainFromAssistant',
};

export function secondBrainNoteOriginLabel(origin: SecondBrainNoteOrigin): string | null {
    return NOTE_ORIGIN_LABEL[origin] ?? null;
}

/** What kind of thing a live subject is, shown beside its name. */
const SUBJECT_TYPE_LABEL: Record<Exclude<SecondBrainSubjectType, 'LOOSE'>, string> = {
    HABIT: 'SecondBrainSubjectHabit',
    GOAL: 'SecondBrainSubjectGoal',
    ROUTINE: 'SecondBrainSubjectRoutine',
    CATEGORY: 'SecondBrainSubjectCategory',
};

/** What a deleted thing was, said on the tag its notes carry. */
const DELETED_LABEL: Record<SecondBrainFormerType, string> = {
    HABIT: 'SecondBrainSubjectDeletedHabit',
    GOAL: 'SecondBrainSubjectDeletedGoal',
    ROUTINE: 'SecondBrainSubjectDeletedRoutine',
};

/**
 * The label beside a subject's name: what kind of thing it is, or, for a thing that was
 * deleted, a tag saying so ("deleted habit"). Null when there is nothing to say.
 *
 * A deleted habit's notes move to its category and show there as their own subject, so the
 * type alone ("category") would claim the notes are about the category. The tag wins.
 * A LOOSE subject's thing is gone with no category to move to. When it does not say what it
 * was (a deleted category's notes), the tag only says it was deleted.
 */
export function secondBrainSubjectLabel(
    subject: Pick<SecondBrainMemorySubject, 'type' | 'formerType'>,
): { key: string; deleted: boolean } | null {
    if (subject.formerType) {
        const key = DELETED_LABEL[subject.formerType];
        return key ? { key, deleted: true } : { key: 'SecondBrainSubjectDeleted', deleted: true };
    }
    if (subject.type === 'LOOSE') return { key: 'SecondBrainSubjectDeleted', deleted: true };
    const key = SUBJECT_TYPE_LABEL[subject.type];
    return key ? { key, deleted: false } : null;
}

/** The heading over a group of notes: the category's name, or the label for the rest. */
export const SECOND_BRAIN_MEMORY_OTHER_GROUP = 'SecondBrainMemoryOtherGroup';

export function secondBrainGroupHeading(
    group: Pick<SecondBrainMemoryGroup, 'categoryId' | 'categoryName'>,
): { name: string } | { key: string } {
    return group.categoryId != null && group.categoryName
        ? { name: group.categoryName }
        : { key: SECOND_BRAIN_MEMORY_OTHER_GROUP };
}

/**
 * A stable key for a subject. Its id is not enough: a LOOSE subject has none, and a category's
 * own notes and the notes a deleted habit left on it share the category's id.
 */
export function secondBrainSubjectKey(subject: SecondBrainMemorySubject): string {
    return [subject.type, subject.id ?? '', subject.formerType ?? '', subject.name].join(':');
}

/** How many notes the memory block holds. */
export function secondBrainNoteCount(memory: SecondBrainMemoryGroup[]): number {
    return memory.reduce(
        (total, group) => total + group.subjects.reduce((sum, subject) => sum + subject.notes.length, 0),
        0,
    );
}

/** The memory with one note replaced by what the server answered for it, in the same place. */
export function secondBrainMemoryWithNote(
    memory: SecondBrainMemoryGroup[],
    note: SecondBrainNote,
): SecondBrainMemoryGroup[] {
    return memory.map((group) => ({
        ...group,
        subjects: group.subjects.map((subject) =>
            subject.notes.some((item) => item.id === note.id)
                ? { ...subject, notes: subject.notes.map((item) => (item.id === note.id ? note : item)) }
                : subject,
        ),
    }));
}

/**
 * The memory without one note. A subject left with no notes goes, and so does a group left
 * with no subjects: the server sends neither, so the page would otherwise show something a
 * reload would not.
 */
export function secondBrainMemoryWithoutNote(
    memory: SecondBrainMemoryGroup[],
    noteId: string,
): SecondBrainMemoryGroup[] {
    return memory
        .map((group) => ({
            ...group,
            subjects: group.subjects
                .map((subject) => ({ ...subject, notes: subject.notes.filter((note) => note.id !== noteId) }))
                .filter((subject) => subject.notes.length > 0),
        }))
        .filter((group) => group.subjects.length > 0);
}

/**
 * Whether an answer left notes on things, which means the page reads itself again: where a
 * note lands in the memory block (which category, which subject) is the server's call. An
 * answer from a server older than the notes has no `notes` at all, and that counts as none.
 */
export function secondBrainAnswerLeftNotes(result: Pick<SecondBrainAnswerResult, 'notes'>): boolean {
    return Array.isArray(result.notes) && result.notes.length > 0;
}

/** A note's date as the page shows it, in the reader's language. Empty for a date it cannot read. */
export function secondBrainNoteDate(iso: string, locale: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    try {
        return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
    } catch {
        return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
    }
}

/**
 * The page as every block can read it. A server older than the memory sends neither `memory`
 * nor `oldNote`, and one older than the weekly review sends none of its six fields. Each is
 * given its empty value here, so no block has to ask whether a list exists before mapping it.
 */
export function secondBrainPageDefaults(page: SecondBrainOverview): SecondBrainPage {
    return {
        ...page,
        memory: page.memory ?? [],
        oldNote: page.oldNote ?? [],
        review: page.review ?? null,
        reviewDue: page.reviewDue ?? false,
        weeks: page.weeks ?? [],
        patterns: page.patterns ?? [],
        drift: page.drift ?? [],
        emailAlerts: page.emailAlerts ?? false,
    };
}

/**
 * Whether the overview on the page is today's: written, and not marked stale by the server.
 *
 * Used after a failed overview write. A client can give up on the request while the server
 * goes on and writes the overview, so the page is read again, and a fresh overview found
 * there replaces the error.
 */
export function secondBrainOverviewIsFresh(insight: Pick<SecondBrainInsight, 'text' | 'stale'> | null | undefined): boolean {
    return Boolean(insight?.text) && insight?.stale === false;
}

/**
 * Whether an overview that a read brought back is the one a failed write was asked for.
 *
 * The request can die while the server goes on writing: a phone lost its connection, the app
 * went to the background, or a client gave up before the model answered. The overview then
 * exists and the page would say it does not. A fresh overview (written, and today's) found by
 * reading the page again settles it.
 *
 * With one exception. When today's overview was already on screen and the person asked for a
 * new one, the old one is fresh too, so freshness alone proves nothing and the error would
 * vanish over a rewrite that never happened. Only an overview written at another moment than
 * the one that was there counts.
 *
 * @param before the overview on screen when the write set off, or null when there was none
 * @param next the overview the read after the failure brought back
 */
export function secondBrainOverviewLanded(
    before: Pick<SecondBrainInsight, 'text' | 'stale' | 'generatedAt'> | null | undefined,
    next: Pick<SecondBrainInsight, 'text' | 'stale' | 'generatedAt'> | null | undefined,
): boolean {
    return (
        secondBrainOverviewIsFresh(next) &&
        !(secondBrainOverviewIsFresh(before) && before?.generatedAt === next?.generatedAt)
    );
}

/**
 * Whether the AI side of the page is in use, which is while an overview exists. Only then is
 * there anything to turn off.
 */
export function secondBrainAiInUse(overview: Pick<SecondBrainOverview, 'insight'>): boolean {
    return Boolean(overview.insight?.text);
}

/** A sentence for the page: a translation key and what goes into it. Shown with `t(key, params)`. */
export type SecondBrainMessage = {
    key: string;
    params?: Record<string, string | number>;
};

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const isWeekday = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 7;

/**
 * The small label over a pattern and how it is drawn. Written out so a key sweep can see every
 * one. The tone says which way the pattern points: `flame` for something getting worse, `ok`
 * for something holding or improving, `neutral` for one that is neither.
 */
export const SECOND_BRAIN_PATTERN: Record<SecondBrainPatternKind, { label: string; tone: SecondBrainVerdictTone }> = {
    WEEKDAY_MISS: { label: 'SecondBrainPatternKindWeekdayMiss', tone: 'flame' },
    FALLING: { label: 'SecondBrainPatternKindFalling', tone: 'flame' },
    OFTEN_SKIPPED: { label: 'SecondBrainPatternKindOftenSkipped', tone: 'flame' },
    AREA_FALLING: { label: 'SecondBrainPatternKindAreaFalling', tone: 'flame' },
    MOOD_LINK: { label: 'SecondBrainPatternKindMoodLink', tone: 'neutral' },
    RISING: { label: 'SecondBrainPatternKindRising', tone: 'ok' },
    AREA_RISING: { label: 'SecondBrainPatternKindAreaRising', tone: 'ok' },
    LONG_STEADY: { label: 'SecondBrainPatternKindLongSteady', tone: 'ok' },
};

/**
 * One pattern as a sentence, in the reader's voice ("You missed…") or, with the `Draft`
 * suffix, in the person's own ("I missed… Help me…") for the assistant's input.
 *
 * WEEKDAY_MISS has one key per weekday (`…WeekdayMiss1` Monday to `…WeekdayMiss7` Sunday)
 * because a weekday in a Portuguese sentence changes the words around it ("das segundas-feiras",
 * "dos sábados"), and no single template says all seven well.
 *
 * Null for a kind this build does not know, or a pattern missing the numbers its sentence
 * needs: a block skips it instead of printing a sentence with holes.
 */
function patternSentence(pattern: SecondBrainPattern, suffix: '' | 'Draft'): SecondBrainMessage | null {
    const { name, fromPercent, toPercent } = pattern;
    const moved = isCount(fromPercent) && isCount(toPercent);
    switch (pattern.kind) {
        case 'WEEKDAY_MISS':
            if (!name || !isWeekday(pattern.weekday) || !isCount(pattern.asked) || !isCount(pattern.missed)) return null;
            return {
                key: `SecondBrainPatternWeekdayMiss${suffix}${pattern.weekday}`,
                params: { name, missed: pattern.missed, asked: pattern.asked },
            };
        case 'FALLING':
            if (!name || !moved) return null;
            return { key: `SecondBrainPatternFalling${suffix}`, params: { name, from: fromPercent, to: toPercent } };
        case 'RISING':
            if (!name || !moved) return null;
            return { key: `SecondBrainPatternRising${suffix}`, params: { name, from: fromPercent, to: toPercent } };
        case 'OFTEN_SKIPPED':
            if (!name || !isCount(pattern.asked) || !isCount(pattern.skipped)) return null;
            return {
                key: `SecondBrainPatternOftenSkipped${suffix}`,
                params: { name, skipped: pattern.skipped, asked: pattern.asked },
            };
        case 'LONG_STEADY':
            if (!name || !isCount(pattern.weeks)) return null;
            return { key: `SecondBrainPatternLongSteady${suffix}`, params: { name, weeks: pattern.weeks } };
        case 'AREA_FALLING':
            if (!name || !moved) return null;
            return { key: `SecondBrainPatternAreaFalling${suffix}`, params: { name, from: fromPercent, to: toPercent } };
        case 'AREA_RISING':
            if (!name || !moved) return null;
            return { key: `SecondBrainPatternAreaRising${suffix}`, params: { name, from: fromPercent, to: toPercent } };
        case 'MOOD_LINK':
            if (!moved) return null;
            return { key: `SecondBrainPatternMoodLink${suffix}`, params: { from: fromPercent, to: toPercent } };
        default:
            return null;
    }
}

/** What a pattern says, for the page. */
export function secondBrainPatternMessage(pattern: SecondBrainPattern): SecondBrainMessage | null {
    return patternSentence(pattern, '');
}

/**
 * The message a pattern hands to the assistant: the same facts in the person's voice, ending
 * in what they want help with. It only fills the assistant's input. Nothing is sent until the
 * person sends it.
 */
export function secondBrainPatternDraft(pattern: SecondBrainPattern): SecondBrainMessage | null {
    return patternSentence(pattern, 'Draft');
}

/** A stable key for a pattern in a list. One item can only hold one pattern, so kind and subject are enough. */
export function secondBrainPatternKey(pattern: SecondBrainPattern): string {
    return [pattern.kind, pattern.subjectType ?? '', pattern.subjectId ?? pattern.name ?? '', pattern.weekday ?? ''].join(':');
}

/**
 * One drift item as a sentence, with the same two voices as a pattern.
 *
 * A goal behind its pace has three sentences: days left (plural by `count`), ending today, and
 * past its date (plural by `count`, the days since). "0 days left" and "-3 days left" are
 * both true and both read like a bug. A habit not done once has its own sentence too.
 */
function driftSentence(item: SecondBrainDriftItem, suffix: '' | 'Draft'): SecondBrainMessage | null {
    switch (item.kind) {
        case 'GONE_QUIET':
            if (!isCount(item.days)) return null;
            return { key: `SecondBrainDriftGoneQuiet${suffix}`, params: { days: item.days } };
        case 'HABIT_SLIPPING':
            if (!item.name || !isCount(item.asked) || !isCount(item.checked)) return null;
            // "0 of the last 5 times" is how a table says it. A person says "none of the last 5".
            if (item.checked === 0) {
                return { key: `SecondBrainDriftHabitNone${suffix}`, params: { name: item.name, asked: item.asked } };
            }
            return {
                key: `SecondBrainDriftHabit${suffix}`,
                params: { name: item.name, checked: item.checked, asked: item.asked },
            };
        case 'GOAL_BEHIND': {
            if (!item.name || !isCount(item.daysRemaining)) return null;
            const days = item.daysRemaining;
            if (days < 0) return { key: `SecondBrainDriftGoalOverdue${suffix}`, params: { name: item.name, count: -days } };
            if (days === 0) return { key: `SecondBrainDriftGoalBehindToday${suffix}`, params: { name: item.name } };
            return { key: `SecondBrainDriftGoalBehind${suffix}`, params: { name: item.name, count: days } };
        }
        default:
            return null;
    }
}

/** What a drift item says, for the page and for the daily briefing. */
export function secondBrainDriftMessage(item: SecondBrainDriftItem): SecondBrainMessage | null {
    return driftSentence(item, '');
}

/** The message a drift item hands to the assistant, in the person's voice. */
export function secondBrainDriftDraft(item: SecondBrainDriftItem): SecondBrainMessage | null {
    return driftSentence(item, 'Draft');
}

/** A stable key for a drift item in a list. GONE_QUIET has no subject and comes at most once. */
export function secondBrainDriftKey(item: SecondBrainDriftItem): string {
    return [item.kind, item.subjectId ?? ''].join(':');
}

/** A calendar date off the wire (`yyyy-MM-dd`) as a UTC instant, or null when it is not one. */
function parseDay(iso: string): Date | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
    if (!match) return null;
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Formats a calendar date. Always in UTC, the zone it was parsed in: a week's Monday must read
 * as Monday for a reader west of Greenwich too.
 */
function formatDay(date: Date, locale: string, options: Intl.DateTimeFormatOptions): string {
    try {
        return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(date);
    } catch {
        return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(date);
    }
}

export type SecondBrainWeekdayWidth = 'long' | 'short' | 'narrow';

/**
 * The name of an ISO weekday (1 Monday to 7 Sunday) in the reader's language. Empty for a
 * number that is not a weekday.
 */
export function secondBrainWeekdayName(weekday: number, locale: string, width: SecondBrainWeekdayWidth = 'long'): string {
    if (!isWeekday(weekday)) return '';
    // 1 January 2024 was a Monday, so the day of that month is the ISO weekday.
    return formatDay(new Date(Date.UTC(2024, 0, weekday)), locale, { weekday: width });
}

/** The weekday a calendar date falls on, by name. Empty for a date it cannot read. */
export function secondBrainDayName(iso: string, locale: string, width: SecondBrainWeekdayWidth = 'long'): string {
    const date = parseDay(iso);
    return date ? formatDay(date, locale, { weekday: width }) : '';
}

/** A week's Monday as the eight-week line labels it: day and short month. Empty for a date it cannot read. */
export function secondBrainWeekLabel(weekStart: string, locale: string): string {
    const date = parseDay(weekStart);
    return date ? formatDay(date, locale, { day: 'numeric', month: 'short' }) : '';
}

/**
 * A reviewed week as "23 Nov to 29 Nov", in the reader's language. The two dates are formatted
 * apart and joined by a translated word, since the range formatter is missing on the phone's
 * JavaScript engine. Null when either date cannot be read.
 */
export function secondBrainWeekRange(weekStart: string, weekEnd: string, locale: string): SecondBrainMessage | null {
    const from = secondBrainWeekLabel(weekStart, locale);
    const to = secondBrainWeekLabel(weekEnd, locale);
    if (!from || !to) return null;
    return { key: 'SecondBrainReviewWeekRange', params: { from, to } };
}

/**
 * Whether the eight-week line has anything to draw. A new account gets eight weeks with no
 * percentage, and eight empty bars would say "you did nothing" about weeks that asked nothing.
 */
export function secondBrainWeeksHaveData(weeks: SecondBrainWeekPoint[] | null | undefined): boolean {
    return (weeks ?? []).some((week) => week.percent != null);
}

/** One week of the eight-week line in words, which is what a screen reader gets instead of the bar. */
export function secondBrainWeekMessage(point: SecondBrainWeekPoint, locale: string): SecondBrainMessage {
    const week = secondBrainWeekLabel(point.weekStart, locale);
    return point.percent == null
        ? { key: 'SecondBrainPatternWeekEmpty', params: { week } }
        : { key: 'SecondBrainPatternWeek', params: { week, percent: point.percent } };
}

/**
 * How much of a day got done, 0 to 100, with skips out of both sides as everywhere else. Null
 * for a day with nothing left to do once the skips are out, which draws as an empty bar.
 */
export function secondBrainDayPercent(day: Pick<SecondBrainReviewDay, 'asked' | 'checked' | 'skipped'>): number | null {
    const due = day.asked - day.skipped;
    if (due <= 0) return null;
    return Math.min(100, Math.max(0, Math.round((day.checked * 100) / due)));
}

/**
 * One day of a reviewed week in words, for the text beside or behind its bar.
 *
 * @param dayName the weekday in the reader's language, from `secondBrainDayName`
 */
export function secondBrainReviewDayMessage(
    day: Pick<SecondBrainReviewDay, 'asked' | 'checked' | 'skipped'>,
    dayName: string,
): SecondBrainMessage {
    const due = day.asked - day.skipped;
    return due > 0
        ? { key: 'SecondBrainReviewDay', params: { day: dayName, checked: day.checked, asked: due } }
        : { key: 'SecondBrainReviewDayEmpty', params: { day: dayName } };
}

/** Items of a reviewed week neither checked nor skipped. Never negative. */
export function secondBrainReviewOpenCount(routine: Pick<SecondBrainReviewRoutine, 'asked' | 'checked' | 'skipped'>): number {
    return Math.max(0, routine.asked - routine.checked - routine.skipped);
}

export type SecondBrainDelta = SecondBrainMessage & { direction: 'up' | 'down' | 'same' };

/**
 * A reviewed week against the week before, in the words the routines block already uses. Null
 * when either week has no percentage, since there is nothing to compare.
 */
export function secondBrainReviewDelta(
    routine: Pick<SecondBrainReviewRoutine, 'percent' | 'previousPercent'>,
): SecondBrainDelta | null {
    if (routine.percent == null || routine.previousPercent == null) return null;
    const points = routine.percent - routine.previousPercent;
    if (points > 0) return { key: 'SecondBrainRoutineUp', params: { points }, direction: 'up' };
    if (points < 0) return { key: 'SecondBrainRoutineDown', params: { points: -points }, direction: 'down' };
    return { key: 'SecondBrainRoutineSame', direction: 'same' };
}

/**
 * The categories whose week differs from the week before. A category with no week before has
 * nothing to have moved from, and one that held level is not news. The server's order (worst
 * first) is kept.
 */
export function secondBrainReviewMovedAreas(areas: SecondBrainReviewArea[]): SecondBrainReviewArea[] {
    return (areas ?? []).filter((area) => area.previousPercent != null && area.previousPercent !== area.percent);
}

/**
 * A goal that was behind when the review was written. Past tense on purpose: an old review
 * says how the goal stood then, which is not how it stands now.
 */
export function secondBrainReviewGoalBehindMessage(goal: { name: string; daysRemaining: number }): SecondBrainMessage {
    const days = goal.daysRemaining;
    if (days < 0) return { key: 'SecondBrainReviewGoalOverdue', params: { name: goal.name, count: -days } };
    if (days === 0) return { key: 'SecondBrainReviewGoalBehindToday', params: { name: goal.name } };
    return { key: 'SecondBrainReviewGoalBehind', params: { name: goal.name, count: days } };
}

/**
 * The week's mood in one sentence, against the week before when that one has an average.
 *
 * @param formatNumber the app's locale formatter, so Portuguese gets its decimal comma
 */
export function secondBrainReviewMoodMessage(
    mood: SecondBrainReviewMood,
    formatNumber: (value: number) => string,
): SecondBrainMessage {
    const params = { average: formatNumber(mood.average), count: mood.daysLogged };
    return mood.previousAverage == null
        ? { key: 'SecondBrainReviewMood', params }
        : { key: 'SecondBrainReviewMoodAgainst', params: { ...params, previous: formatNumber(mood.previousAverage) } };
}

/**
 * Whether a review on screen still has to be recorded as seen: it has never been, and this
 * visit has not already said so. The server only keeps the first time, so a second call would
 * be harmless and wasted.
 *
 * @param marked the ids this visit already reported
 */
export function secondBrainReviewNeedsSeen(
    review: Pick<SecondBrainWeeklyReview, 'id' | 'seenAt'> | null | undefined,
    marked: ReadonlySet<string>,
): boolean {
    return !!review && review.seenAt == null && !marked.has(review.id);
}

/**
 * The Monday of the last closed week, read off the page's week strip (its last entry), or null
 * when the page sent no strip: the ROUTINES source is off, or the server predates the strip.
 */
export function secondBrainLastClosedWeek(
    weeks: Pick<SecondBrainWeekPoint, 'weekStart'>[] | null | undefined,
): string | null {
    return weeks && weeks.length > 0 ? weeks[weeks.length - 1].weekStart : null;
}

/**
 * Whether a review still takes an intention. Only the review of the last closed week does: an
 * intention is for the week after the review's, and for an older review that week is over
 * (the server answers 409 `SECOND_BRAIN_REVIEW_CLOSED`).
 *
 * Being the newest review on the page is not enough. On the first visit after a week closes
 * the newest one on record is still the week before's until the new review is written, which
 * can take most of a minute or fail. A form open on it meanwhile takes text the server will
 * refuse, and the text is lost when the new review arrives.
 *
 * @param newestId the id of the review the page read sent, which is always the newest
 * @param lastClosedWeek {@link secondBrainLastClosedWeek}. Null leaves the newest review open,
 *        and the server decides
 */
export function secondBrainIntentionIsOpen(
    review: Pick<SecondBrainWeeklyReview, 'id' | 'weekStart'>,
    newestId: string | null | undefined,
    lastClosedWeek?: string | null,
): boolean {
    if (newestId == null || review.id !== newestId) return false;
    return lastClosedWeek == null || review.weekStart === lastClosedWeek;
}

/**
 * The reviews the page can page through, newest first, once the earlier ones are fetched. The
 * review from the page read goes first and replaces its copy in the fetched list, because it
 * is the one the page keeps writing to (seen, intention, a paragraph that arrived late).
 */
export function secondBrainReviewHistory(
    current: SecondBrainWeeklyReview | null,
    fetched: SecondBrainWeeklyReview[] | null,
): SecondBrainWeeklyReview[] {
    const earlier = (fetched ?? []).filter((review) => review.id !== current?.id);
    return current ? [current, ...earlier] : earlier;
}
