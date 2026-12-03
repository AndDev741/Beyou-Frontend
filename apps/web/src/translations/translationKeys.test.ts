import fs from "fs";
import path from "path";
import { resources } from '@beyou/i18n';
import { KNOWN_TOOLS } from "@beyou/state/agent/toolRegistry";
import {
    SECOND_BRAIN_MEMORY_OTHER_GROUP,
    SECOND_BRAIN_PATTERN,
    SECOND_BRAIN_QUESTION_LABEL,
    secondBrainDriftDraft,
    secondBrainDriftMessage,
    secondBrainFactOriginLabel,
    secondBrainNoteOriginLabel,
    secondBrainPatternDraft,
    secondBrainPatternMessage,
    secondBrainReviewDayMessage,
    secondBrainReviewDelta,
    secondBrainReviewGoalBehindMessage,
    secondBrainReviewMoodMessage,
    secondBrainSubjectLabel,
    secondBrainWeekMessage,
    secondBrainWeekRange,
} from "@beyou/state";
import type { SecondBrainDriftItem, SecondBrainPattern } from "@beyou/types/secondBrain/secondBrain";

const en = resources.en.translation;
const pt = resources.pt.translation;

/**
 * Guard: every literal i18n key used in the codebase must exist in BOTH
 * locales (project convention: all user-facing text supports en and pt).
 *
 * A missing key silently renders raw (e.g. "DeleteHabitPhrase" shown to the
 * user inside the delete dialog), so this fails the build instead.
 *
 * Dynamic keys (t(variable), t(`template`)) are out of scope — only string
 * literals are extracted.
 */
const SRC_DIR = path.resolve(__dirname, "..");

function collectLiteralKeys(): Set<string> {
    const keys = new Set<string>();
    const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir)) {
            const full = path.join(dir, entry);
            if (fs.statSync(full).isDirectory()) {
                walk(full);
                continue;
            }
            if (!/\.(tsx?|jsx?)$/.test(entry) || /\.test\./.test(entry)) continue;
            const source = fs.readFileSync(full, "utf8");
            for (const match of source.matchAll(/\bt\(\s*(["'])((?:(?!\1).)+)\1\s*[,)]/g)) {
                keys.add(match[2]);
            }
        }
    };
    walk(SRC_DIR);
    return keys;
}

test("every literal t() key exists in the EN and PT translation files", () => {
    const used = collectLiteralKeys();
    expect(used.size).toBeGreaterThan(200); // sanity: extraction actually ran

    // A plural key is called as `t("DaysLeft", { count })` and stored as `DaysLeft_one` /
    // `DaysLeft_other`: the bare key never exists, and i18next picks the form itself.
    const has = (table: Record<string, unknown>, key: string) =>
        key in table || `${key}_one` in table || `${key}_other` in table;
    const missingEn = [...used].filter((key) => !has(en, key)).sort();
    const missingPt = [...used].filter((key) => !has(pt, key)).sort();

    expect(missingEn).toEqual([]);
    expect(missingPt).toEqual([]);
});

/**
 * Every key in both locales, nested ones included, as dotted paths.
 *
 * Object.keys alone stops at the top level, which left whole nested blocks
 * unguarded — `AgentTool` holds one label per agent tool and a label added to
 * only one language passed this test. The agent chat reads those through a
 * template literal (`t(\`AgentTool.${tool}\`, tool)`), so a missing one does not
 * throw: it renders the raw tool name, e.g. "createUserListRoutine".
 */
function flattenKeys(node: unknown, prefix = ""): string[] {
    if (node === null || typeof node !== "object") return [prefix];
    return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
        flattenKeys(value, prefix ? `${prefix}.${key}` : key),
    );
}

test("EN and PT translation files declare the same keys, nested ones included", () => {
    const enKeys = new Set(flattenKeys(en));
    const ptKeys = new Set(flattenKeys(pt));

    const onlyEn = [...enKeys].filter((key) => !ptKeys.has(key)).sort();
    const onlyPt = [...ptKeys].filter((key) => !enKeys.has(key)).sort();

    expect(onlyEn).toEqual([]);
    expect(onlyPt).toEqual([]);
});

/**
 * The gap the test above cannot close: en/pt parity says the two files agree, not that
 * either of them covers the tools that exist. Seven Focus Mode tools shipped with no
 * label at all and the chat rendered the raw `getItemMicroTasks` at the user, in both
 * languages, which is exactly the failure the note above predicted.
 *
 * KNOWN_TOOLS is not the whole registry — that lives on the backend — but it is every
 * name the two apps state an opinion about (the shared list in @beyou/state), which is where a
 * new tool gets added first.
 */
test("every agent tool the app knows about has a label in both languages", () => {
    const labelled = (locale: typeof en) => Object.keys(locale.AgentTool ?? {});
    const missingEn = KNOWN_TOOLS.filter((tool) => !labelled(en).includes(tool)).sort();
    const missingPt = KNOWN_TOOLS.filter((tool) => !labelled(pt).includes(tool)).sort();

    expect(missingEn).toEqual([]);
    expect(missingPt).toEqual([]);
});

/**
 * The Second Brain labels are picked by the shared rules in @beyou/state, through a variable,
 * so the literal-key sweep above never sees them. Each one is asked for here, for every value
 * its enum can take, so a label added to the rules without its text fails in both languages.
 */
test("every label the shared Second Brain rules pick exists in both languages", () => {
    const factOrigins = ["USER", "ANSWER", "ASSISTANT", "OLD_NOTE"] as const;
    const noteOrigins = ["USER", "ANSWER", "ASSISTANT"] as const;
    const types = ["HABIT", "GOAL", "ROUTINE", "CATEGORY", "LOOSE"] as const;
    const formerTypes = [null, "HABIT", "GOAL", "ROUTINE"] as const;
    const keys = [
        ...Object.values(SECOND_BRAIN_QUESTION_LABEL),
        ...factOrigins.map(secondBrainFactOriginLabel),
        ...noteOrigins.map(secondBrainNoteOriginLabel),
        ...types.flatMap((type) => formerTypes.map((formerType) => secondBrainSubjectLabel({ type, formerType })?.key)),
        SECOND_BRAIN_MEMORY_OTHER_GROUP,
    ].filter((key): key is string => !!key);

    expect(keys.filter((key) => !(key in en)).sort()).toEqual([]);
    expect(keys.filter((key) => !(key in pt)).sort()).toEqual([]);
});

/**
 * The review, pattern and drift sentences are picked by the shared rules too, and the phone
 * words its screens through the same ones. Every sentence a rule can pick is asked for here:
 * each pattern kind (one per weekday for the weekday pattern), each drift kind in each of its
 * forms, and both voices of each, the page's and the draft handed to the assistant. A plural
 * sentence is stored as `Key_one` / `Key_other`.
 */
test("every sentence the shared Second Brain rules pick exists in both languages", () => {
    const pattern = (patch: Partial<SecondBrainPattern>): SecondBrainPattern => ({
        kind: "FALLING",
        subjectType: "HABIT",
        subjectId: "h1",
        name: "Gym",
        weekday: null,
        asked: 6,
        missed: 5,
        skipped: 4,
        fromPercent: 80,
        toPercent: 45,
        weeks: 6,
        ...patch,
    });
    const patterns = [
        ...[1, 2, 3, 4, 5, 6, 7].map((weekday) => pattern({ kind: "WEEKDAY_MISS", weekday })),
        ...(Object.keys(SECOND_BRAIN_PATTERN) as SecondBrainPattern["kind"][])
            .filter((kind) => kind !== "WEEKDAY_MISS")
            .map((kind) => pattern({ kind })),
    ];
    const drift = (patch: Partial<SecondBrainDriftItem>): SecondBrainDriftItem => ({
        kind: "HABIT_SLIPPING",
        subjectType: "HABIT",
        subjectId: "h1",
        name: "Gym",
        asked: 5,
        checked: 1,
        daysRemaining: 12,
        days: 4,
        ...patch,
    });
    const drifts = [
        drift({ kind: "GONE_QUIET" }),
        drift({ kind: "HABIT_SLIPPING" }),
        drift({ kind: "HABIT_SLIPPING", checked: 0 }),
        drift({ kind: "GOAL_BEHIND", daysRemaining: 12 }),
        drift({ kind: "GOAL_BEHIND", daysRemaining: 0 }),
        drift({ kind: "GOAL_BEHIND", daysRemaining: -3 }),
    ];
    const format = (value: number) => String(value);

    const messages = [
        ...patterns.flatMap((item) => [secondBrainPatternMessage(item), secondBrainPatternDraft(item)]),
        ...drifts.flatMap((item) => [secondBrainDriftMessage(item), secondBrainDriftDraft(item)]),
        secondBrainWeekRange("2026-11-23", "2026-11-29", "en"),
        secondBrainWeekMessage({ weekStart: "2026-11-23", percent: 72 }, "en"),
        secondBrainWeekMessage({ weekStart: "2026-11-23", percent: null }, "en"),
        secondBrainReviewDayMessage({ asked: 6, checked: 5, skipped: 0 }, "Monday"),
        secondBrainReviewDayMessage({ asked: 0, checked: 0, skipped: 0 }, "Monday"),
        secondBrainReviewDelta({ percent: 81, previousPercent: 74 }),
        secondBrainReviewDelta({ percent: 60, previousPercent: 74 }),
        secondBrainReviewDelta({ percent: 74, previousPercent: 74 }),
        secondBrainReviewGoalBehindMessage({ name: "Save", daysRemaining: 12 }),
        secondBrainReviewGoalBehindMessage({ name: "Save", daysRemaining: 0 }),
        secondBrainReviewGoalBehindMessage({ name: "Save", daysRemaining: -2 }),
        secondBrainReviewMoodMessage({ average: 3.8, previousAverage: 3.2, daysLogged: 5 }, format),
        secondBrainReviewMoodMessage({ average: 3.8, previousAverage: null, daysLogged: 5 }, format),
    ];
    // Every one of these inputs is well formed, so a null here is a rule that lost a kind.
    expect(messages.filter((message) => message === null)).toEqual([]);

    const keys = [
        ...messages.map((message) => message?.key),
        ...Object.values(SECOND_BRAIN_PATTERN).map((entry) => entry.label),
    ].filter((key): key is string => !!key);
    expect(keys.length).toBeGreaterThan(50);

    const has = (table: Record<string, unknown>, key: string) =>
        key in table || (`${key}_one` in table && `${key}_other` in table);
    expect([...new Set(keys)].filter((key) => !has(en, key)).sort()).toEqual([]);
    expect([...new Set(keys)].filter((key) => !has(pt, key)).sort()).toEqual([]);
});

/**
 * A sentence that takes a number and a name must take the same ones in both languages: a
 * `{{missed}}` in English and a `{{skipped}}` in Portuguese prints a hole on the phone and the
 * web alike, and no key sweep sees it.
 */
test("the Second Brain review, pattern, drift and briefing sentences use the same placeholders in both languages", () => {
    const placeholders = (text: unknown) =>
        [...String(text).matchAll(/{{\s*(\w+)\s*}}/g)].map((match) => match[1]).sort();
    const prefixes = ["SecondBrainReview", "SecondBrainPattern", "SecondBrainDrift", "SecondBrainAlerts", "SecondBrainAiOff", "BriefingSecondBrain"];
    const keys = Object.keys(en).filter((key) => prefixes.some((prefix) => key.startsWith(prefix)));
    expect(keys.length).toBeGreaterThan(90);

    const table = (locale: unknown) => locale as Record<string, unknown>;
    const mismatched = keys.filter(
        (key) => JSON.stringify(placeholders(table(en)[key])) !== JSON.stringify(placeholders(table(pt)[key])),
    );
    expect(mismatched).toEqual([]);
});
