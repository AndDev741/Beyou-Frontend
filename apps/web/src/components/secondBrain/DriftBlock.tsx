import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { CloudOff, Sparkles, Target, TrendingDown } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { secondBrainDriftDraft, secondBrainDriftKey, secondBrainDriftMessage } from "@beyou/state";
import type { RootState } from "@beyou/state/rootReducer";
import type { SecondBrainDriftItem, SecondBrainDriftKind } from "@beyou/types/secondBrain/secondBrain";
import Button from "../Button";
import { openAgentPanelWithDraft } from "../agent/agentPanelBus";
import Block from "./Block";

type DriftBlockProps = {
    /** At most three, in the order the server ranked them. */
    drift: SecondBrainDriftItem[];
};

/** The icon per kind. The sentences are shared with the phone app. */
const DRIFT_ICON: Record<SecondBrainDriftKind, LucideIcon> = {
    GONE_QUIET: CloudOff,
    HABIT_SLIPPING: TrendingDown,
    GOAL_BEHIND: Target,
};

/**
 * What the person is moving away from right now: a habit they were keeping that slipped this
 * week, a goal behind with its date close, days in a row with nothing checked.
 *
 * It sits right under the overview because it is the overview's verdict made specific. Each
 * item offers the assistant, with a message already written in the person's own voice. The
 * hand-off only fills the assistant's input, so nothing changes until they send it.
 *
 * The block is not drawn at all with nothing drifting. An empty "you are drifting from
 * nothing" card would be a daily non-event taking the second place on the page.
 */
export default function DriftBlock({ drift }: DriftBlockProps) {
    const { t } = useTranslation();
    // Hidden until onboarding finishes, like the hand-off after an answer: a draft handed to a
    // hidden assistant would sit parked and turn up in its input days later.
    const assistantReady = useSelector((state: RootState) => state.perfil.isTutorialCompleted);

    // An item this build cannot word (a kind from a newer server) is left out.
    const items = drift
        .map((item) => ({ item, message: secondBrainDriftMessage(item), draft: secondBrainDriftDraft(item) }))
        .filter((entry) => entry.message !== null);
    if (items.length === 0) return null;

    return (
        <Block title={t("SecondBrainDriftTitle")} hint={t("SecondBrainDriftHint")} testId="second-brain-drift">
            <ul className="flex flex-col divide-y divide-border">
                {items.map(({ item, message, draft }) => {
                    const Icon = DRIFT_ICON[item.kind];
                    return (
                        <li
                            key={secondBrainDriftKey(item)}
                            className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 md:flex-row md:items-center md:justify-between"
                            data-testid="second-brain-drift-item"
                        >
                            <p className="flex min-w-0 items-start gap-2.5 text-sm leading-snug text-text">
                                <Icon size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-flame" />
                                <span className="min-w-0 break-words">{message && t(message.key, message.params)}</span>
                            </p>
                            {assistantReady && draft && (
                                <Button
                                    text={t("SecondBrainDriftTalk")}
                                    mode="tonal"
                                    size="small"
                                    icon={<Sparkles size={14} />}
                                    className="shrink-0 self-start md:self-auto"
                                    onClick={() => openAgentPanelWithDraft(t(draft.key, draft.params))}
                                    testId="second-brain-drift-talk"
                                />
                            )}
                        </li>
                    );
                })}
            </ul>
        </Block>
    );
}
