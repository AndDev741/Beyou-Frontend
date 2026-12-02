import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Brain } from "lucide-react";
import { briefingSecondBrain, secondBrainDriftKey, secondBrainDriftMessage } from "@beyou/state";
import type { DailyBriefing } from "@beyou/types/briefing/briefing";

type Props = {
    briefing: DailyBriefing;
    /** The dialog's own close, which is what records that the person saw it. */
    onClose: () => void;
};

/**
 * What Second Brain has for the morning: a week that closed and has not been read, and the
 * things the person is drifting from, each in the sentence the Second Brain page uses.
 *
 * Renders nothing for an account that does not use Second Brain, a server that predates the
 * weekly review, or a morning with neither.
 *
 * The link closes the dialog before it leaves. The study section has no link out for the
 * reason that a link that only navigated would leave the briefing unseen, and it would open
 * again on the next dashboard visit. Going through `onClose` first keeps that from happening
 * here, so this section can lead somewhere.
 */
export default function BriefingSecondBrain({ briefing, onClose }: Props) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const secondBrain = briefingSecondBrain(briefing);
    if (!secondBrain) return null;

    // An item this build cannot word (a kind from a newer server) is left out.
    const drift = secondBrain.drift
        .map((item) => ({ item, message: secondBrainDriftMessage(item) }))
        .filter((entry) => entry.message !== null);
    if (!secondBrain.reviewWeekStart && drift.length === 0) return null;

    const open = () => {
        onClose();
        navigate("/second-brain");
    };

    return (
        <section
            aria-labelledby="briefing-second-brain-title"
            data-testid="briefing-second-brain"
            className="mt-6 flex flex-col gap-2.5 rounded-control border border-border bg-surface p-3.5"
        >
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <h3 id="briefing-second-brain-title" className="flex items-center gap-2 text-sm font-semibold text-text">
                    <Brain size={14} className="shrink-0 text-accent" aria-hidden="true" />
                    {t("BriefingSecondBrainHeading")}
                </h3>
                <button
                    type="button"
                    onClick={open}
                    className="inline-flex items-center gap-1 rounded-control text-[13px] font-semibold text-accent transition-colors duration-200 hover:text-accent-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    data-testid="briefing-second-brain-open"
                >
                    {t("BriefingSecondBrainOpen")}
                    <ArrowRight size={14} aria-hidden="true" />
                </button>
            </div>

            {secondBrain.reviewWeekStart && (
                <p className="text-sm leading-snug text-text" data-testid="briefing-second-brain-review">
                    {t("BriefingSecondBrainReview")}
                </p>
            )}

            {drift.length > 0 && (
                <ul className="flex flex-col gap-1.5" data-testid="briefing-second-brain-drift">
                    {drift.map(({ item, message }) => (
                        <li key={secondBrainDriftKey(item)} className="text-sm leading-snug text-text-2">
                            {message && t(message.key, message.params)}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
