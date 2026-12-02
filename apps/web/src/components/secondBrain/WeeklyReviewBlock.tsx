import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Minus } from "lucide-react";
import {
    secondBrainDayName,
    secondBrainDayPercent,
    secondBrainIntentionIsOpen,
    secondBrainReviewDayMessage,
    secondBrainReviewDelta,
    secondBrainReviewGoalBehindMessage,
    secondBrainReviewMoodMessage,
    secondBrainReviewMovedAreas,
    secondBrainReviewOpenCount,
    secondBrainWeekRange,
} from "@beyou/state";
import {
    SECOND_BRAIN_INTENTION_MAX,
    type SecondBrainReviewGoals,
    type SecondBrainReviewRoutine,
    type SecondBrainWeeklyReview,
} from "@beyou/types/secondBrain/secondBrain";
import Button from "../Button";
import BeyouIcon from "../../ui/BeyouIcon";
import IconButton from "../../ui/IconButton";
import Ring from "../../ui/Ring";
import Bars, { type Bar } from "./Bars";
import Block, { Shimmer } from "./Block";
import { PatternList } from "./RoutineBlock";

type WeeklyReviewBlockProps = {
    /** What the block pages through, newest first. Empty until a week closed with something in it. */
    reviews: SecondBrainWeeklyReview[];
    /** The review the page read sent. Only that one can still take an intention. */
    newestId: string | null;
    /** The Monday of the last closed week, or null when the page does not know it. */
    lastClosedWeek: string | null;
    /** True while the server writes the week that just closed. */
    writing: boolean;
    /** False until the earlier weeks were fetched, which happens the first time somebody asks. */
    earlierLoaded: boolean;
    loadingEarlier: boolean;
    /** Resolves false when the fetch failed (the caller has toasted). */
    onLoadEarlier: () => Promise<boolean>;
    /** Told about every review that comes on screen. The caller reports each one once. */
    onSeen: (review: SecondBrainWeeklyReview) => void;
    /** Resolves true when the server kept the intention. On false the caller has toasted. */
    onSaveIntention: (id: string, text: string) => Promise<boolean>;
};

const heading = "text-[13px] font-semibold text-text-2";

/** The week's headline: the ring, the percentage in words, and the week before. */
function Headline({ routine }: { routine: SecondBrainReviewRoutine | null }) {
    const { t } = useTranslation();
    if (!routine) {
        return <p className="text-sm leading-relaxed text-text-2">{t("SecondBrainReviewNoRoutine")}</p>;
    }
    const delta = secondBrainReviewDelta(routine);
    const counts = t("SecondBrainReviewCounts", {
        checked: routine.checked,
        skipped: routine.skipped,
        open: secondBrainReviewOpenCount(routine),
    });
    return (
        <div className="flex items-center gap-4">
            {routine.percent != null && (
                <Ring size={68} state="progress" progress={routine.percent / 100} label={`${routine.percent}%`} />
            )}
            <div className="min-w-0">
                <p className="text-sm font-semibold text-text" data-testid="second-brain-review-percent">
                    {routine.percent != null
                        ? t("SecondBrainReviewPercent", { percent: routine.percent })
                        : t("SecondBrainReviewAllSkipped")}
                </p>
                {delta && (
                    <p
                        className={`mt-1 inline-flex items-center gap-1 text-[13px] ${
                            delta.direction === "up"
                                ? "text-success"
                                : delta.direction === "down"
                                  ? "text-flame"
                                  : "text-text-2"
                        }`}
                        data-testid="second-brain-review-delta"
                    >
                        {delta.direction === "up" ? (
                            <ArrowUpRight size={15} aria-hidden="true" />
                        ) : delta.direction === "down" ? (
                            <ArrowDownRight size={15} aria-hidden="true" />
                        ) : (
                            <Minus size={15} aria-hidden="true" />
                        )}
                        {t(delta.key, delta.params)}
                    </p>
                )}
                <p className="mt-1 font-mono text-xs text-text-3">{counts}</p>
            </div>
        </div>
    );
}

/** A heading and a line of names: what came back this week, what started to slip. */
function Names({ title, tone, names, testId }: { title: string; tone: "success" | "flame"; names: string[]; testId: string }) {
    if (names.length === 0) return null;
    return (
        <div data-testid={testId}>
            <h3 className={`text-[13px] font-semibold ${tone === "success" ? "text-success" : "text-flame"}`}>{title}</h3>
            <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                {names.map((name) => (
                    <li key={name} className="min-w-0 break-words text-sm text-text">
                        {name}
                    </li>
                ))}
            </ul>
        </div>
    );
}

function Goals({ goals, formatNumber }: { goals: SecondBrainReviewGoals; formatNumber: (value: number) => string }) {
    const { t } = useTranslation();
    if (goals.completed.length + goals.moved.length + goals.behind.length === 0) return null;
    return (
        <div data-testid="second-brain-review-goals">
            <h3 className={heading}>{t("SecondBrainReviewGoalsTitle")}</h3>
            <ul className="mt-2 flex flex-col gap-1.5 text-sm leading-snug">
                {goals.completed.map((goal) => (
                    <li key={`done:${goal.name}`} className="text-success">
                        {t("SecondBrainReviewGoalCompleted", { name: goal.name })}
                    </li>
                ))}
                {goals.moved.map((goal) => (
                    <li key={`moved:${goal.name}`} className="text-text">
                        {t("SecondBrainReviewGoalMoved", {
                            name: goal.name,
                            from: formatNumber(goal.from),
                            to: formatNumber(goal.to),
                            target: formatNumber(goal.target),
                            unit: goal.unit,
                        })}
                    </li>
                ))}
                {goals.behind.map((goal) => {
                    const message = secondBrainReviewGoalBehindMessage(goal);
                    return (
                        <li key={`behind:${goal.name}`} className="text-flame">
                            {t(message.key, message.params)}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

/**
 * What the person wants from the week ahead. One short line, kept on the review, read back by
 * the next review and carried by the assistant through the week.
 */
function IntentionForm({
    review,
    onSave,
}: {
    review: SecondBrainWeeklyReview;
    onSave: (id: string, text: string) => Promise<boolean>;
}) {
    const { t } = useTranslation();
    const inputId = useId();
    const kept = review.intention ?? "";
    const [text, setText] = useState(kept);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);

    // What the server holds changed under the field: a save just landed, or the page was read
    // again after the assistant touched it. Either way the field shows what is kept.
    useEffect(() => {
        setText(kept);
    }, [kept]);

    const trimmed = text.trim();
    // Blank is a real save when there was something to clear.
    const changed = trimmed !== kept;

    const submit = async () => {
        if (!changed || saving) return;
        setSaving(true);
        const ok = await onSave(review.id, trimmed);
        setSaving(false);
        setSaved(ok);
    };

    return (
        <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
                event.preventDefault();
                void submit();
            }}
        >
            <label htmlFor={inputId} className="text-sm font-semibold text-text">
                {t("SecondBrainReviewIntentionLabel")}
            </label>
            <textarea
                id={inputId}
                rows={2}
                value={text}
                maxLength={SECOND_BRAIN_INTENTION_MAX}
                aria-describedby={`${inputId}-help`}
                onChange={(event) => {
                    setText(event.target.value);
                    setSaved(false);
                }}
                onKeyDown={(event) => {
                    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                        event.preventDefault();
                        void submit();
                    }
                }}
                className="w-full resize-y rounded-control border border-border bg-bg px-3 py-2.5 text-sm leading-relaxed text-text transition-colors duration-200 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                data-testid="second-brain-review-intention-input"
            />
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <p id={`${inputId}-help`} className="min-w-0 text-[12.5px] text-text-3">
                    {t("SecondBrainReviewIntentionHelp")}
                </p>
                <div className="flex items-center gap-3">
                    {text.length > SECOND_BRAIN_INTENTION_MAX * 0.8 && (
                        <span className="font-mono text-[11px] text-text-3">
                            {text.length}/{SECOND_BRAIN_INTENTION_MAX}
                        </span>
                    )}
                    <Button
                        text={t("Save")}
                        mode="tonal"
                        size="small"
                        type="submit"
                        disabled={!changed || saving}
                        testId="second-brain-review-intention-save"
                    />
                </div>
            </div>
            {saved && (
                <p role="status" className="text-[13px] text-success" data-testid="second-brain-review-intention-saved">
                    {t("SecondBrainReviewIntentionSaved")}
                </p>
            )}
        </form>
    );
}

/**
 * One week, closed: what it was against the week before, day by day, what slipped and what
 * held, the goals and areas that moved, the mood, a paragraph when the AI side is in use, and
 * one line the person writes about the week ahead.
 *
 * The numbers are as the week stood when the review was written. A check made late on a past
 * day does not change a stored review, which is why the goals read in the past tense.
 *
 * Earlier weeks are one press away and fetched on that first press. Most visits read the
 * newest review and leave, and the list of twelve is not worth a request on every one of them.
 */
export default function WeeklyReviewBlock({
    reviews,
    newestId,
    lastClosedWeek,
    writing,
    earlierLoaded,
    loadingEarlier,
    onLoadEarlier,
    onSeen,
    onSaveIntention,
}: WeeklyReviewBlockProps) {
    const { t, i18n } = useTranslation();
    const locale = i18n.language;
    // Null follows the newest review, so a review written while the block is open comes up by
    // itself. An id pins the block to the week somebody paged to.
    const [shownId, setShownId] = useState<string | null>(null);
    // "Earlier" was pressed before the earlier weeks were fetched: step once they land.
    const [stepWhenLoaded, setStepWhenLoaded] = useState(false);

    const found = shownId ? reviews.findIndex((review) => review.id === shownId) : 0;
    const position = found < 0 ? 0 : found;
    const shown: SecondBrainWeeklyReview | undefined = reviews[position];

    useEffect(() => {
        if (shown) onSeen(shown);
    }, [shown, onSeen]);

    useEffect(() => {
        if (!stepWhenLoaded || !earlierLoaded) return;
        setStepWhenLoaded(false);
        const earlier = reviews[position + 1];
        if (earlier) setShownId(earlier.id);
    }, [stepWhenLoaded, earlierLoaded, reviews, position]);

    const formatNumber = (value: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);

    if (!shown) {
        return (
            <Block title={t("SecondBrainReviewTitle")} testId="second-brain-review">
                {writing ? (
                    <div data-testid="second-brain-review-writing">
                        <Shimmer label={t("SecondBrainReviewWriting")} lines={["w-full", "w-[90%]", "w-2/3"]} />
                        <p className="mt-4 text-[13px] text-text-3">{t("SecondBrainReviewWriting")}</p>
                    </div>
                ) : (
                    <p className="max-w-[56ch] text-sm leading-relaxed text-text-2" data-testid="second-brain-review-empty">
                        {t("SecondBrainReviewEmpty")}
                    </p>
                )}
            </Block>
        );
    }

    const goEarlier = () => {
        if (earlierLoaded) {
            const earlier = reviews[position + 1];
            if (earlier) setShownId(earlier.id);
            return;
        }
        setStepWhenLoaded(true);
        void onLoadEarlier().then((ok) => {
            if (!ok) setStepWhenLoaded(false);
        });
    };
    const goLater = () => {
        const later = reviews[position - 1];
        // Back on the newest, the block follows it again.
        if (later) setShownId(position - 1 === 0 ? null : later.id);
    };

    const range = secondBrainWeekRange(shown.weekStart, shown.weekEnd, locale);
    const routine = shown.routine;
    const days: Bar[] = (routine?.days ?? []).map((day) => {
        const due = day.asked - day.skipped;
        const sentence = secondBrainReviewDayMessage(day, secondBrainDayName(day.date, locale));
        return {
            id: day.date,
            percent: secondBrainDayPercent(day),
            value: due > 0 ? `${day.checked}/${due}` : undefined,
            label: secondBrainDayName(day.date, locale, "short"),
            text: t(sentence.key, sentence.params),
        };
    });
    const movedAreas = secondBrainReviewMovedAreas(shown.areas ?? []);
    const mood = shown.mood ? secondBrainReviewMoodMessage(shown.mood, formatNumber) : null;
    const intentionOpen = secondBrainIntentionIsOpen(shown, newestId, lastClosedWeek);

    return (
        <Block
            title={t("SecondBrainReviewTitle")}
            hint={range ? t(range.key, range.params) : undefined}
            testId="second-brain-review"
            action={
                <div className="flex items-center gap-1">
                    <IconButton
                        label={t("SecondBrainReviewPrevious")}
                        onClick={goEarlier}
                        disabled={loadingEarlier || (earlierLoaded && position >= reviews.length - 1)}
                        data-testid="second-brain-review-earlier"
                    >
                        <ChevronLeft size={16} aria-hidden="true" />
                    </IconButton>
                    <IconButton
                        label={t("SecondBrainReviewNext")}
                        onClick={goLater}
                        disabled={position === 0}
                        data-testid="second-brain-review-later"
                    >
                        <ChevronRight size={16} aria-hidden="true" />
                    </IconButton>
                </div>
            }
        >
            {/* The status region is always there, so a screen reader hears it fill. */}
            <p role="status" className={writing || loadingEarlier ? "mb-4 text-[13px] text-text-3" : "sr-only"}>
                {writing ? t("SecondBrainReviewWriting") : loadingEarlier ? t("SecondBrainReviewLoadingEarlier") : ""}
            </p>

            <div className="flex flex-col gap-6" data-testid="second-brain-review-week" data-week={shown.weekStart}>
                <Headline routine={routine} />

                {days.length > 0 && (
                    <div>
                        <h3 className={heading}>{t("SecondBrainReviewDaysTitle")}</h3>
                        <div className="mt-2.5 max-w-[420px]">
                            <Bars bars={days} caption={t("SecondBrainReviewDaysTitle")} testId="second-brain-review-days" />
                        </div>
                    </div>
                )}

                {(shown.previousIntention || shown.text) && (
                    <div className="flex flex-col gap-3">
                        {shown.previousIntention && (
                            <p
                                className="border-l-2 border-accent/50 pl-3 text-sm leading-snug text-text-2"
                                data-testid="second-brain-review-previous-intention"
                            >
                                {t("SecondBrainReviewPreviousIntention", { text: shown.previousIntention })}
                            </p>
                        )}
                        {shown.text && (
                            <p
                                className="max-w-[64ch] whitespace-pre-line text-[15px] leading-[1.65] text-text"
                                data-testid="second-brain-review-text"
                            >
                                {shown.text}
                            </p>
                        )}
                    </div>
                )}

                {routine && (routine.slipping.length > 0 || routine.steady.length > 0) && (
                    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                        <PatternList
                            title={t("SecondBrainSlipping")}
                            tone="flame"
                            items={routine.slipping}
                            empty={t("SecondBrainNothingSlipping")}
                            testId="second-brain-review-slipping"
                        />
                        <PatternList
                            title={t("SecondBrainSteady")}
                            tone="success"
                            items={routine.steady}
                            empty={t("SecondBrainNothingSteady")}
                            testId="second-brain-review-steady"
                        />
                    </div>
                )}

                {routine && (routine.recovered.length > 0 || routine.newlySlipping.length > 0) && (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
                        <Names
                            title={t("SecondBrainReviewRecovered")}
                            tone="success"
                            names={routine.recovered}
                            testId="second-brain-review-recovered"
                        />
                        <Names
                            title={t("SecondBrainReviewNewlySlipping")}
                            tone="flame"
                            names={routine.newlySlipping}
                            testId="second-brain-review-newly-slipping"
                        />
                    </div>
                )}

                {shown.goals && <Goals goals={shown.goals} formatNumber={formatNumber} />}

                {movedAreas.length > 0 && (
                    <div data-testid="second-brain-review-areas">
                        <h3 className={heading}>{t("SecondBrainReviewAreasTitle")}</h3>
                        <ul className="mt-2 flex flex-col gap-2">
                            {movedAreas.map((area) => {
                                const up = area.percent > (area.previousPercent ?? area.percent);
                                return (
                                    // Stacked on a phone, where a long category name and the
                                    // change beside it would leave room for neither.
                                    <li
                                        key={area.categoryId}
                                        className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between md:gap-3"
                                    >
                                        <span className="flex min-w-0 items-center gap-2">
                                            <BeyouIcon id={area.iconId} size={16} className="shrink-0 text-text-2" showFallback />
                                            <span className="truncate text-sm text-text">{area.name}</span>
                                        </span>
                                        <span
                                            className={`inline-flex shrink-0 items-center gap-1 pl-6 text-xs md:pl-0 md:text-right ${
                                                up ? "text-success" : "text-flame"
                                            }`}
                                        >
                                            {up ? (
                                                <ArrowUpRight size={14} aria-hidden="true" />
                                            ) : (
                                                <ArrowDownRight size={14} aria-hidden="true" />
                                            )}
                                            {t("SecondBrainReviewAreaChange", {
                                                percent: area.percent,
                                                previous: area.previousPercent,
                                            })}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                )}

                {mood && (
                    <p className="text-sm leading-snug text-text-2" data-testid="second-brain-review-mood">
                        {t(mood.key, mood.params)}
                    </p>
                )}

                {intentionOpen ? (
                    <div className="border-t border-border pt-5">
                        {/* Keyed by the review, so a week paged to starts the field from its own text. */}
                        <IntentionForm key={shown.id} review={shown} onSave={onSaveIntention} />
                    </div>
                ) : shown.intention ? (
                    // An older review's week ahead is over. What was wanted from it is read, not edited.
                    <p
                        className="border-t border-border pt-5 text-sm leading-snug text-text-2"
                        data-testid="second-brain-review-intention-kept"
                    >
                        {t("SecondBrainReviewIntentionKept", { text: shown.intention })}
                    </p>
                ) : null}
            </div>
        </Block>
    );
}
