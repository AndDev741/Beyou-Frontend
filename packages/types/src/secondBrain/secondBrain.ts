import type { BriefingGoal } from '../briefing/briefing';

/**
 * Second Brain: the page where a person sees what Beyou understands about their life, answers
 * what it still wants to know, and decides what it may read.
 *
 * Every percentage and verdict here is computed on the server, for the reason the daily
 * briefing gives: two clients would each round their own way and disagree about the same week.
 */

/** Mirrors the backend enum. A source that is off contributes nothing anywhere. */
export const SECOND_BRAIN_SOURCES = ['ROUTINES', 'GOALS', 'MOOD', 'CALENDAR', 'NOTEBOOK', 'IDEAS'] as const;

export type SecondBrainSource = (typeof SECOND_BRAIN_SOURCES)[number];

export type SecondBrainSourceState = {
    source: SecondBrainSource;
    enabled: boolean;
};

export const SECOND_BRAIN_FACT_KINDS = ['OBJECTIVE', 'LIKE', 'ABOUT'] as const;

export type SecondBrainFactKind = (typeof SECOND_BRAIN_FACT_KINDS)[number];

/** The server's cap. Facts ride along with every chat, so their size is a cost. */
export const SECOND_BRAIN_FACT_TEXT_MAX = 200;
/** The server's cap on one note about a habit, goal, routine or category. */
export const SECOND_BRAIN_NOTE_TEXT_MAX = 500;
export const SECOND_BRAIN_FACT_LIMIT = 20;
export const SECOND_BRAIN_ANSWER_MAX = 2000;
/** The most questions the server keeps open at once. */
export const SECOND_BRAIN_OPEN_QUESTIONS_MAX = 5;
/** The server's cap on what a person says they want from the week ahead. */
export const SECOND_BRAIN_INTENTION_MAX = 200;
/** How many earlier reviews the page asks for. The server keeps a year of them at most. */
export const SECOND_BRAIN_REVIEWS_LIMIT = 12;

/**
 * Where a profile line came from. USER typed it on the page; ANSWER came out of a reply to a
 * question; ASSISTANT was written by the chat assistant; OLD_NOTE was kept from the hidden note
 * the assistant used to keep, when the person reviewed it on the page.
 */
export type SecondBrainFactOrigin = 'USER' | 'ANSWER' | 'ASSISTANT' | 'OLD_NOTE';

/** One thing every chat should know: an objective, something the person likes, or a fact about them. */
export type SecondBrainFact = {
    id: string;
    kind: SecondBrainFactKind;
    text: string;
    origin: SecondBrainFactOrigin;
    createdAt: string;
    updatedAt: string;
};

export type SecondBrainFactInput = {
    kind: SecondBrainFactKind;
    text: string;
};

export type SecondBrainQuestionKind =
    | 'PROFILE_OBJECTIVES'
    | 'PROFILE_LIKES'
    | 'PROFILE_ABOUT'
    | 'CHECK_IN'
    | 'FOLLOW_UP'
    /**
     * Asked once about a habit, goal or routine created after the account's first visit. The
     * text already carries the thing's name, in the language of the account at creation.
     */
    | 'NEW_THING'
    /**
     * Asked about a habit that slipped or a goal that fell behind. Tied to its thing like
     * NEW_THING, and the answer always leaves a note on it.
     */
    | 'DRIFT';

export type SecondBrainQuestion = {
    id: string;
    kind: SecondBrainQuestionKind;
    /** Written by the server in the account's language, so it is shown as it comes. */
    text: string;
    status: 'OPEN' | 'ANSWERED' | 'SKIPPED';
    answer: string | null;
    createdAt: string;
    answeredAt: string | null;
};

export type SecondBrainAnswerResult = {
    question: SecondBrainQuestion;
    /** What the answer added to the profile. Empty when it held nothing lasting. */
    learned: SecondBrainFact[];
    /**
     * The notes the answer left on habits, goals, routines or categories. Empty when none.
     * Where a note lands in the memory block is decided on the server, so a client that gets
     * any here reads the page again instead of placing them itself.
     */
    notes: SecondBrainNote[];
};

/**
 * Where a note about a thing came from: typed by the person, an answer on the page, or the
 * assistant. Editing a note keeps its origin, as editing a profile line does.
 */
export type SecondBrainNoteOrigin = 'USER' | 'ANSWER' | 'ASSISTANT';

/** One dated line about a habit, goal, routine or category. */
export type SecondBrainNote = {
    id: string;
    /** 1 to 500 characters. */
    text: string;
    origin: SecondBrainNoteOrigin;
    /** The thing's name when the note was written. Kept when the thing is deleted. */
    subjectName: string;
    createdAt: string;
    updatedAt: string;
};

/**
 * What a group of notes is about. LOOSE is a note whose thing is gone and that has no
 * category left to move to.
 */
export type SecondBrainSubjectType = 'HABIT' | 'GOAL' | 'ROUTINE' | 'CATEGORY' | 'LOOSE';

/** What a deleted thing used to be, carried on the notes it left behind. */
export type SecondBrainFormerType = 'HABIT' | 'GOAL' | 'ROUTINE';

/** One thing and its notes, oldest first, which is the timeline the page draws. */
export type SecondBrainMemorySubject = {
    type: SecondBrainSubjectType;
    /** The thing's id; the category's own id for a CATEGORY subject; null for LOOSE. */
    id: string | null;
    /** The live name while the thing exists, the name kept on its notes once it does not. */
    name: string;
    iconId: string | null;
    /**
     * Set when the thing was deleted. A deleted habit's or goal's notes move to its first
     * category and show there as a subject of their own, apart from the category's notes.
     */
    formerType: SecondBrainFormerType | null;
    notes: SecondBrainNote[];
};

/**
 * One category's notes. The group with a null category holds routines and loose notes, and
 * comes last. The server sends no empty groups.
 */
export type SecondBrainMemoryGroup = {
    categoryId: string | null;
    categoryName: string | null;
    categoryIconId: string | null;
    subjects: SecondBrainMemorySubject[];
};

/**
 * What came back from keeping or dropping one line of the old note: the lines still left, and
 * the profile line it became when it was kept (null when it was dropped).
 */
export type SecondBrainOldNoteResult = {
    lines: string[];
    fact: SecondBrainFact | null;
};

/**
 * What the overview says first. The page shows it as a label, because the point of the page
 * is to know this at a glance and prose has to be read to be known.
 */
export type SecondBrainVerdict = 'ON_COURSE' | 'DRIFTING' | 'TOO_EARLY';

export type SecondBrainInsight = {
    text: string | null;
    /** Null while nothing has been written yet. */
    verdict: SecondBrainVerdict | null;
    generatedAt: string | null;
    /**
     * True when there is nothing written yet, or what is there was written before the
     * account's current day. A stale overview is rewritten on the first visit of the day.
     */
    stale: boolean;
};

/**
 * One routine item's week, counted per time it came up: an item in two routines, or twice in
 * one, counts twice on the same day.
 */
export type SecondBrainItemPattern = {
    name: string;
    /** Times it came up, skipped ones included. */
    asked: number;
    checked: number;
    /**
     * Times it was skipped. On a slipping item it tells a habit dropped on purpose from one
     * forgotten; a steady item always has zero.
     */
    skipped: number;
};

export type SecondBrainRoutine = {
    /** Null on an account's first week, when there is nothing to divide. */
    thisWeekPercent: number | null;
    previousWeekPercent: number | null;
    slipping: SecondBrainItemPattern[];
    steady: SecondBrainItemPattern[];
};

/** A category seen as a life area: how much of what it asked for got done lately. */
export type SecondBrainArea = {
    categoryId: string;
    name: string;
    iconId: string | null;
    asked: number;
    checked: number;
    percent: number | null;
};

/** One closed week on the eight-week line. */
export type SecondBrainWeekPoint = {
    /** The week's Monday, `yyyy-MM-dd`. */
    weekStart: string;
    /** Null for a week with nothing asked. */
    percent: number | null;
};

/** One day of a reviewed week. A day with no snapshot is all zeros. */
export type SecondBrainReviewDay = {
    date: string;
    asked: number;
    checked: number;
    skipped: number;
};

export type SecondBrainReviewRoutine = {
    asked: number;
    checked: number;
    skipped: number;
    /** Null when everything asked that week was skipped. */
    percent: number | null;
    /** The week before. Null when nothing was asked then. */
    previousPercent: number | null;
    /** Exactly seven, Monday first. */
    days: SecondBrainReviewDay[];
    slipping: SecondBrainItemPattern[];
    steady: SecondBrainItemPattern[];
    /** Names of items that were slipping the week before and were done this week. */
    recovered: string[];
    /** Names of items slipping this week that were fine the week before. */
    newlySlipping: string[];
};

export type SecondBrainReviewGoalMove = {
    name: string;
    unit: string;
    from: number;
    to: number;
    target: number;
};

export type SecondBrainReviewGoals = {
    completed: { name: string }[];
    /** Open goals whose value moved since the review before. Empty on a first review. */
    moved: SecondBrainReviewGoalMove[];
    /** Negative `daysRemaining` means the date passed. */
    behind: { name: string; daysRemaining: number }[];
};

/** A category's week against the week before. Worst first, as the server sends them. */
export type SecondBrainReviewArea = {
    categoryId: string;
    name: string;
    iconId: string | null;
    percent: number;
    previousPercent: number | null;
};

/** Mood levels only. What the person wrote in the diary is never part of a review. */
export type SecondBrainReviewMood = {
    average: number;
    previousAverage: number | null;
    daysLogged: number;
};

/**
 * One week's closing. The numbers are as the week stood when the review was written: a late
 * check on a past day does not rewrite it.
 */
export type SecondBrainWeeklyReview = {
    id: string;
    /** A Monday. */
    weekStart: string;
    /** Its Sunday. */
    weekEnd: string;
    /** Null when the routines source was off or nothing was asked that week. */
    routine: SecondBrainReviewRoutine | null;
    /** Null when the goals source was off. */
    goals: SecondBrainReviewGoals | null;
    areas: SecondBrainReviewArea[];
    /** Null when the mood source was off or no level was logged that week. */
    mood: SecondBrainReviewMood | null;
    /** The model's paragraph. Null when the AI side was not in use or the call failed. */
    text: string | null;
    /** What the person wants from the week AFTER this one. */
    intention: string | null;
    /** The intention kept on the review of the week before this one. */
    previousIntention: string | null;
    /** When the person first saw it on the page. */
    seenAt: string | null;
    createdAt: string;
};

export const SECOND_BRAIN_PATTERN_KINDS = [
    'WEEKDAY_MISS',
    'FALLING',
    'RISING',
    'OFTEN_SKIPPED',
    'LONG_STEADY',
    'AREA_FALLING',
    'AREA_RISING',
    'MOOD_LINK',
] as const;

export type SecondBrainPatternKind = (typeof SECOND_BRAIN_PATTERN_KINDS)[number];

/**
 * Something eight closed weeks show that one week cannot. Computed on every read and never
 * stored. Which fields are set depends on the kind; the rest are null.
 */
export type SecondBrainPattern = {
    kind: SecondBrainPatternKind;
    /** Null for MOOD_LINK, which is about the whole routine. */
    subjectType: 'HABIT' | 'TASK' | 'CATEGORY' | null;
    /** The live thing's id when it still exists. */
    subjectId: string | null;
    /** The item's or category's name. Null for MOOD_LINK. */
    name: string | null;
    /** WEEKDAY_MISS: ISO day of the week, 1 Monday to 7 Sunday. */
    weekday: number | null;
    /** WEEKDAY_MISS: times it came up on that weekday. OFTEN_SKIPPED: times in the last four weeks. */
    asked: number | null;
    /** WEEKDAY_MISS: of `asked`, the times it was not done. */
    missed: number | null;
    /** OFTEN_SKIPPED: of `asked`, the times it was skipped. */
    skipped: number | null;
    /** FALLING, RISING, AREA_*: the first four weeks. MOOD_LINK: low-mood days. */
    fromPercent: number | null;
    /** FALLING, RISING, AREA_*: the last four weeks. MOOD_LINK: good-mood days. */
    toPercent: number | null;
    /** LONG_STEADY: closed weeks in a row with every time done. */
    weeks: number | null;
};

export const SECOND_BRAIN_DRIFT_KINDS = ['GONE_QUIET', 'HABIT_SLIPPING', 'GOAL_BEHIND'] as const;

export type SecondBrainDriftKind = (typeof SECOND_BRAIN_DRIFT_KINDS)[number];

/** Something the person is moving away from right now. Computed on every read, never stored. */
export type SecondBrainDriftItem = {
    kind: SecondBrainDriftKind;
    /** Null for GONE_QUIET, which is about every routine at once. */
    subjectType: 'HABIT' | 'GOAL' | null;
    /** Never null for HABIT_SLIPPING and GOAL_BEHIND. */
    subjectId: string | null;
    name: string | null;
    /** HABIT_SLIPPING: the seven days ending yesterday. */
    asked: number | null;
    checked: number | null;
    /** GOAL_BEHIND: days to the end date, negative once it passed. */
    daysRemaining: number | null;
    /** GONE_QUIET: days in a row, ending yesterday, with items asked and none checked. */
    days: number | null;
};

export type SecondBrainOverview = {
    insight: SecondBrainInsight;
    goalsAhead: BriefingGoal[];
    /** Null when the routines source is off. */
    routine: SecondBrainRoutine | null;
    areas: SecondBrainArea[];
    /** Open questions only, oldest first. */
    questions: SecondBrainQuestion[];
    facts: SecondBrainFact[];
    sources: SecondBrainSourceState[];
    aiAvailable: boolean;
    /** The notes about things, grouped by category. Empty when there are none. */
    memory: SecondBrainMemoryGroup[];
    /**
     * The note the assistant used to keep out of sight, split into sentences for the person to
     * keep in the profile or drop. Empty once it is dealt with. Until then it still goes with
     * every conversation. Each line is sent back exactly as it came, since the server finds it
     * by its text.
     */
    oldNote: string[];
} & Partial<SecondBrainCoaching>;

/**
 * What the weekly review added to the page read. A server from before it sends none of these,
 * which is why they are optional on `SecondBrainOverview`. Screens read `SecondBrainPage`, where
 * each one is present.
 */
export type SecondBrainCoaching = {
    /** The newest stored review, whichever week it is. Null until a week closed with something in it. */
    review: SecondBrainWeeklyReview | null;
    /**
     * True when the last closed week has something to say and its review is not written yet
     * (or is missing the paragraph it can now have). The page then asks for it, once a visit.
     */
    reviewDue: boolean;
    /** The eight closed weeks ending with the last one, oldest first. Empty when routines are off. */
    weeks: SecondBrainWeekPoint[];
    /** At most six, strongest first inside each kind. Empty when routines are off. */
    patterns: SecondBrainPattern[];
    /** At most three. */
    drift: SecondBrainDriftItem[];
    /** Whether the weekly closing and the drift question are also sent by email. Off until asked for. */
    emailAlerts: boolean;
};

/**
 * The page read with every field present: what `secondBrainPageDefaults` in @beyou/state
 * returns, and what the two apps keep in state and hand to their blocks.
 */
export type SecondBrainPage = SecondBrainOverview & SecondBrainCoaching;
