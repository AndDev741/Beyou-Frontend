import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { Sparkles } from "lucide-react";
import {
    SECOND_BRAIN_PATTERN,
    secondBrainPatternDraft,
    secondBrainPatternKey,
    secondBrainPatternMessage,
    secondBrainWeekLabel,
    secondBrainWeekMessage,
    secondBrainWeeksHaveData,
} from "@beyou/state";
import type { RootState } from "@beyou/state/rootReducer";
import type { SecondBrainPattern, SecondBrainWeekPoint } from "@beyou/types/secondBrain/secondBrain";
import Button from "../Button";
import Chip from "../../ui/Chip";
import { openAgentPanelWithDraft } from "../agent/agentPanelBus";
import Bars, { type Bar } from "./Bars";
import Block from "./Block";

type PatternsBlockProps = {
    /** The eight closed weeks, oldest first. Empty when the routines source is off. */
    weeks: SecondBrainWeekPoint[];
    /** At most six, in the order the server ranked them. */
    patterns: SecondBrainPattern[];
    /** False when the routines source is off: every pattern is read from routine check-ins. */
    enabled: boolean;
};

/**
 * What eight weeks show that one week cannot: a habit that dies on Mondays, an item skipped
 * more often than done, a category sliding for a month.
 *
 * The eight bars come first so the sentences have something to sit under. Each pattern is one
 * sentence with a label saying which way it points, and offers the assistant with a message
 * already written, like the drift block. A steady run is offered too: "is it time to ask more
 * of it" is as fair a question as "why did it stop".
 */
export default function PatternsBlock({ weeks, patterns, enabled }: PatternsBlockProps) {
    const { t, i18n } = useTranslation();
    const locale = i18n.language;
    // Hidden until onboarding finishes, for the reason the questions block gives.
    const assistantReady = useSelector((state: RootState) => state.perfil.isTutorialCompleted);

    const hasHistory = secondBrainWeeksHaveData(weeks);
    const bars: Bar[] = weeks.map((week, index) => {
        const sentence = secondBrainWeekMessage(week, locale);
        const first = index === 0;
        const last = index === weeks.length - 1;
        return {
            id: week.weekStart,
            percent: week.percent,
            value: week.percent != null ? `${week.percent}%` : undefined,
            // Eight dates do not fit under eight bars on a phone, so the two ends carry them, each
            // holding on to its own edge of the chart.
            label: first || last ? secondBrainWeekLabel(week.weekStart, locale) : undefined,
            labelAlign: first ? "start" : last ? "end" : undefined,
            text: t(sentence.key, sentence.params),
        };
    });

    // A pattern this build cannot word (a kind from a newer server) is left out.
    const worded = patterns
        .map((pattern) => ({
            pattern,
            message: secondBrainPatternMessage(pattern),
            draft: secondBrainPatternDraft(pattern),
            meta: SECOND_BRAIN_PATTERN[pattern.kind],
        }))
        .filter((entry) => entry.message !== null && entry.meta);

    return (
        <Block
            title={t("SecondBrainPatternsTitle")}
            hint={enabled && hasHistory ? t("SecondBrainPatternsHint") : undefined}
            testId="second-brain-patterns"
        >
            {hasHistory && (
                <figure className="mb-5 max-w-[460px]">
                    <Bars bars={bars} caption={t("SecondBrainPatternsWeeksLabel")} testId="second-brain-patterns-weeks" />
                    <figcaption className="mt-1.5 text-[12.5px] text-text-3">{t("SecondBrainPatternsWeeksLabel")}</figcaption>
                </figure>
            )}

            {worded.length === 0 ? (
                <p className="max-w-[56ch] text-sm leading-relaxed text-text-2" data-testid="second-brain-patterns-empty">
                    {!enabled
                        ? t("SecondBrainSourceOffBlock")
                        : hasHistory
                          ? t("SecondBrainPatternsNothing")
                          : t("SecondBrainPatternsEmpty")}
                </p>
            ) : (
                <ul className="flex flex-col divide-y divide-border">
                    {worded.map(({ pattern, message, draft, meta }) => (
                        <li
                            key={secondBrainPatternKey(pattern)}
                            className="flex flex-col gap-2.5 py-3.5 first:pt-0 last:pb-0"
                            data-testid="second-brain-pattern"
                            data-kind={pattern.kind}
                        >
                            <Chip variant={meta.tone} size="sm" className="self-start">
                                {t(meta.label)}
                            </Chip>
                            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                                <p className="min-w-0 break-words text-sm leading-snug text-text">
                                    {message && t(message.key, message.params)}
                                </p>
                                {assistantReady && draft && (
                                    <Button
                                        text={t("SecondBrainPatternTalk")}
                                        mode="ghost"
                                        size="small"
                                        icon={<Sparkles size={14} />}
                                        className="shrink-0 self-start md:self-auto"
                                        onClick={() => openAgentPanelWithDraft(t(draft.key, draft.params))}
                                        testId="second-brain-pattern-talk"
                                    />
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </Block>
    );
}
