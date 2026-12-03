import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import {
    getNotificationPreferences,
    updateNotificationPreferences,
} from "@beyou/api/notification/notificationPreferences";
import { getFriendlyErrorMessage } from "@beyou/api/apiError";

type ToggleProps = {
    /** Null while the stored value is unknown, which leaves the switch unavailable. */
    checked: boolean | null;
    saving: boolean;
    label: string;
    onToggle: () => void;
    testId: string;
};

/** One labelled switch of this card. */
function Toggle({ checked, saving, label, onToggle, testId }: ToggleProps) {
    return (
        <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-text-3">{label}</span>

            <button
                type="button"
                role="switch"
                aria-checked={Boolean(checked)}
                aria-label={label}
                disabled={checked === null || saving}
                onClick={onToggle}
                data-testid={testId}
                className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors disabled:opacity-50 ${
                    checked ? "justify-end bg-accent" : "justify-start bg-border"
                }`}
            >
                {/* The knob's colour is per-state rather than fixed, because no single
                    token contrasts with both tracks in both themes: `surface` is white
                    on a near-white off-track in light mode, and near-black on a dark
                    off-track in dark mode, invisible either way. `on-accent` exists to
                    sit on the accent, and `text-3` is mid-grey in both themes, so it
                    reads against the off-track whichever way the theme goes.

                    Positioned by flex rather than an absolute offset: the old version
                    translated the knob by a hardcoded pixel value that had to stay in
                    step with the track's width, and justify-start/end cannot drift. */}
                <span
                    aria-hidden="true"
                    className={`h-5 w-5 rounded-full transition-colors ${checked ? "bg-on-accent" : "bg-text-3"}`}
                />
            </button>
        </div>
    );
}

/**
 * The email switches: the engagement mail, and Second Brain's own (the week's closing and a
 * question when the person drifts).
 *
 * Loads its own state rather than reading the perfil slice, because these preferences do
 * not ride the profile response: they live in their own table (see the backend's V24) and are
 * read by the screens that show them. Putting them in the slice would mean every login on
 * every platform fetching booleans that only this card renders.
 *
 * Two switches because they are two decisions. The engagement mail is on until turned off;
 * Second Brain's is off until turned on, and the same switch sits on the Second Brain page,
 * where the mail is explained next to what it is about. Each saves alone, so flipping one
 * never sends the other's value.
 *
 * The toggles are optimistic and revert on failure. The alternative (disable, await,
 * repaint) makes a switch feel broken on a slow connection, and the failure here costs
 * nothing but a repaint.
 */
export default function NotificationConfiguration() {
    const { t } = useTranslation();
    const [enabled, setEnabled] = useState<boolean | null>(null);
    const [secondBrain, setSecondBrain] = useState<boolean | null>(null);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        let active = true;
        void (async () => {
            const response = await getNotificationPreferences();
            if (!active) return;
            if (response.error) {
                // No toast: the card is one row of a settings page nobody opened to read
                // this, and a red banner on load for a preference the user has not touched
                // is noise. The switches simply stay unavailable.
                setEnabled(null);
                setSecondBrain(null);
                return;
            }
            setEnabled(Boolean(response.data?.engagementEmail));
            // A server from before Second Brain's mail sends no such field. Off is the truth
            // there too: nothing is mailed.
            setSecondBrain(Boolean(response.data?.secondBrainEmail));
        })();
        return () => {
            active = false;
        };
    }, []);

    const handleToggle = async () => {
        if (enabled === null || saving) return;

        const next = !enabled;
        setEnabled(next);
        setSaving(true);

        const response = await updateNotificationPreferences(next);
        if (response.error) {
            setEnabled(!next);
            toast.error(getFriendlyErrorMessage(t, response.error));
        }
        setSaving(false);
    };

    const handleSecondBrainToggle = async () => {
        if (secondBrain === null || saving) return;

        const next = !secondBrain;
        setSecondBrain(next);
        setSaving(true);

        const response = await updateNotificationPreferences({ secondBrainEmail: next });
        if (response.error) {
            setSecondBrain(!next);
            toast.error(getFriendlyErrorMessage(t, response.error));
        }
        setSaving(false);
    };

    return (
        <div className="w-full">
            <h3 className="mb-1.5 block text-[12.5px] font-semibold text-text-2">
                {t("NotificationEmails")}
            </h3>
            <p className="mb-3 text-xs text-text-3">{t("NotificationEmailsDescription")}</p>

            <Toggle
                checked={enabled}
                saving={saving}
                label={t("NotificationEmailsToggle")}
                onToggle={() => void handleToggle()}
                testId="engagement-email-toggle"
            />

            {/* Said plainly and next to the switch, because the alternative is a person
                deciding whether to trust the toggle at all. Transactional mail is not
                affected by it and they should not have to guess that. */}
            <p className="mt-2 text-[11px] text-text-3">{t("NotificationEmailsTransactionalNote")}</p>

            <div className="mt-4 border-t border-border pt-4">
                <Toggle
                    checked={secondBrain}
                    saving={saving}
                    label={t("SecondBrainAlertsToggle")}
                    onToggle={() => void handleSecondBrainToggle()}
                    testId="second-brain-email-toggle"
                />
                <p className="mt-2 text-[11px] text-text-3">{t("SecondBrainAlertsDetail")}</p>
            </div>
        </div>
    );
}
