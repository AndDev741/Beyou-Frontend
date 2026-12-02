import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { CalendarClock, CalendarDays, Lock, Mail, NotebookPen, Smile, StickyNote, Trophy } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { SECOND_BRAIN_SOURCE_TEXT } from "@beyou/state";
import type { SecondBrainSource, SecondBrainSourceState } from "@beyou/types/secondBrain/secondBrain";
import Button from "../Button";
import Modal from "../modals/Modal";
import Block from "./Block";

type SourcesBlockProps = {
    sources: SecondBrainSourceState[];
    /** The source whose switch is waiting on the server, so it cannot be pressed twice. */
    pending: SecondBrainSource | null;
    onToggle: (source: SecondBrainSource, enabled: boolean) => void;
    /** Whether the week's closing and the drift question are also mailed. Off until asked for. */
    emailAlerts: boolean;
    pendingEmailAlerts: boolean;
    onToggleEmailAlerts: (enabled: boolean) => void;
    /** True while an overview exists, which is when there is an AI side to turn off. */
    aiInUse: boolean;
    /** Resolves true when the AI side is off. On false the caller has toasted. */
    onTurnAiOff: () => Promise<boolean>;
};

/** The icon per source. The names and descriptions are shared with the phone app. */
const SOURCE_ICON: Record<SecondBrainSource, LucideIcon> = {
    ROUTINES: CalendarDays,
    GOALS: Trophy,
    MOOD: Smile,
    CALENDAR: CalendarClock,
    NOTEBOOK: NotebookPen,
    IDEAS: StickyNote,
};

type SwitchRowProps = {
    icon: LucideIcon;
    name: string;
    detail: string;
    checked: boolean;
    disabled: boolean;
    onChange: (checked: boolean) => void;
    testId: string;
};

/** One labelled switch: an icon, a name, a line saying exactly what it does, and the switch. */
function SwitchRow({ icon: Icon, name, detail, checked, disabled, onChange, testId }: SwitchRowProps) {
    const nameId = useId();
    return (
        <li className="flex items-start gap-3">
            <Icon size={18} aria-hidden="true" className={`mt-0.5 shrink-0 ${checked ? "text-accent" : "text-text-3"}`} />
            <div className="min-w-0 flex-1">
                <p id={nameId} className="text-sm font-semibold text-text">
                    {name}
                </p>
                <p id={`${nameId}-detail`} className="mt-0.5 text-[13px] leading-snug text-text-2">
                    {detail}
                </p>
            </div>
            <button
                type="button"
                role="switch"
                aria-checked={checked}
                aria-labelledby={nameId}
                aria-describedby={`${nameId}-detail`}
                disabled={disabled}
                onClick={() => onChange(!checked)}
                data-testid={testId}
                className={`flex h-[26px] w-11 shrink-0 items-center rounded-full p-[3px] transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60 ${
                    checked ? "justify-end bg-accent" : "justify-start bg-border"
                }`}
            >
                <span
                    aria-hidden="true"
                    className={`h-5 w-5 rounded-full shadow-sm ${checked ? "bg-on-accent" : "bg-text-3"}`}
                />
            </button>
        </li>
    );
}

/**
 * What Second Brain may read, where else it may reach the person, and the way out of its AI
 * side.
 *
 * The six source switches come first. Off means off everywhere on this page. Under them, apart
 * because it is about sending and not reading, sits the email switch, with one line saying
 * what is mailed. Last, and only while an overview exists, is the control that turns the AI
 * side off. It asks first, because it deletes the overview.
 */
export default function SourcesBlock({
    sources,
    pending,
    onToggle,
    emailAlerts,
    pendingEmailAlerts,
    onToggleEmailAlerts,
    aiInUse,
    onTurnAiOff,
}: SourcesBlockProps) {
    const { t } = useTranslation();
    const confirmTitleId = useId();
    const [confirming, setConfirming] = useState(false);
    const [turningOff, setTurningOff] = useState(false);

    const turnOff = async () => {
        setTurningOff(true);
        const ok = await onTurnAiOff();
        setTurningOff(false);
        if (ok) setConfirming(false);
    };

    return (
        <Block title={t("SecondBrainSourcesTitle")} testId="second-brain-sources">
            <ul className="flex flex-col gap-4">
                {sources.map(({ source, enabled }) => {
                    const meta = SECOND_BRAIN_SOURCE_TEXT[source];
                    const Icon = SOURCE_ICON[source];
                    // A source this build does not know yet is skipped instead of drawn blank.
                    if (!meta || !Icon) return null;
                    return (
                        <SwitchRow
                            key={source}
                            icon={Icon}
                            name={t(meta.name)}
                            detail={t(meta.detail)}
                            checked={enabled}
                            disabled={pending === source}
                            onChange={(value) => onToggle(source, value)}
                            testId={`second-brain-source-${source}`}
                        />
                    );
                })}
            </ul>
            <p className="mt-5 flex items-start gap-2 border-t border-border pt-4 text-[13px] leading-snug text-text-2">
                <Lock size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-text-3" />
                {t("SecondBrainSourcesJournal")}
            </p>

            <ul className="mt-4 border-t border-border pt-4">
                <SwitchRow
                    icon={Mail}
                    name={t("SecondBrainAlertsTitle")}
                    detail={t("SecondBrainAlertsDetail")}
                    checked={emailAlerts}
                    disabled={pendingEmailAlerts}
                    onChange={onToggleEmailAlerts}
                    testId="second-brain-email-alerts"
                />
            </ul>

            {aiInUse && (
                <div className="mt-4 flex flex-col items-start gap-2 border-t border-border pt-4">
                    <p className="text-[13px] leading-snug text-text-2">{t("SecondBrainAiOffDetail")}</p>
                    <button
                        type="button"
                        onClick={() => setConfirming(true)}
                        className="rounded-control py-1 text-[13px] font-semibold text-text-2 underline decoration-border underline-offset-4 transition-colors duration-200 hover:text-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        data-testid="second-brain-ai-off"
                    >
                        {t("SecondBrainAiOffButton")}
                    </button>
                </div>
            )}

            <Modal isOpen={confirming} onClose={() => setConfirming(false)} labelledBy={confirmTitleId} className="max-w-md">
                <h2 id={confirmTitleId} className="text-[15px] font-semibold tracking-[-0.01em] text-text">
                    {t("SecondBrainAiOffConfirmTitle")}
                </h2>
                <p className="mt-1.5 text-[12.5px] leading-snug text-text-2">{t("SecondBrainAiOffConfirmBody")}</p>
                <div className="mt-4 flex justify-end gap-2">
                    <Button text={t("Cancel")} mode="ghost" size="medium" type="button" onClick={() => setConfirming(false)} />
                    <Button
                        text={t("SecondBrainAiOffConfirm")}
                        mode="danger"
                        size="medium"
                        type="button"
                        disabled={turningOff}
                        onClick={() => void turnOff()}
                        testId="second-brain-ai-off-confirm"
                    />
                </div>
            </Modal>
        </Block>
    );
}
