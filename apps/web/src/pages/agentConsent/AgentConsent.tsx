import { useEffect, useId, useState } from "react";
import { useSelector } from "react-redux";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { decideAgentConsent, getAgentConsent } from "@beyou/api/connections/agentsApi";
import { getFriendlyErrorMessage, type ApiErrorPayload } from "@beyou/api/apiError";
import type { RootState } from "@beyou/state/rootReducer";
import type { AgentConsent as Asking } from "@beyou/types/connections/connections";
import type { AuthBootState } from "../../hooks/useSilentRefresh";
import axios from "../../services/axiosConfig";
import { leaveTo } from "../../utils/leaveTo";
import BrandMark from "../../components/brand/BrandMark";
import Button from "../../components/Button";
import FormNotice from "../../components/authentication/FormNotice";
import { Shimmer } from "../../components/secondBrain/Block";
import { forgetAgentConsent, rememberAgentConsent } from "../../components/connections/pendingAgentConsent";

/** The refusals the server gives a request it cannot act on, by OAuth's own codes. */
const REFUSALS = ["invalid_client", "invalid_redirect_uri", "invalid_request"];

/**
 * Where an outside agent sends the person to ask for access to their Beyou.
 *
 * Outside the shell on purpose: there is one question on this page and no navigation around it.
 * The two permissions are separate questions. "Read and change" is preselected, because changing
 * things is what people connect an agent for; reaching Gmail and the other connected apps never is.
 */
export default function AgentConsent({ authState }: { authState: AuthBootState }) {
    const { search } = useLocation();
    // Same double check as ProtectedRoute: authState is the boot's answer, the header is this session's.
    const signedIn = authState === "authenticated" || Boolean(axios.defaults.headers.common.Authorization);

    useEffect(() => {
        if (signedIn) forgetAgentConsent();
    }, [signedIn]);

    if (!signedIn) {
        rememberAgentConsent(search);
        return <Navigate to="/" replace />;
    }
    return <Question search={search} />;
}

function Question({ search }: { search: string }) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const name = useSelector((state: RootState) => state.perfil.username);
    const levels = useId();
    const [asking, setAsking] = useState<Asking | null>(null);
    const [refused, setRefused] = useState<ApiErrorPayload | null>(null);
    const [write, setWrite] = useState(true);
    const [outsideApps, setOutsideApps] = useState(false);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let live = true;
        void getAgentConsent(search, t).then((response) => {
            if (!live) return;
            if (response.success) setAsking(response.success);
            else setRefused(response.error ?? {});
        });
        return () => {
            live = false;
        };
    }, [search, t]);

    const answer = async (approve: boolean) => {
        setBusy(true);
        const response = await decideAgentConsent(
            search,
            { approve, write: approve && write, outsideApps: approve && outsideApps },
            t,
        );
        if (response.success) {
            // Stays busy: the browser is on its way back to the app.
            leaveTo(response.success.redirect);
            return;
        }
        setBusy(false);
        if (REFUSALS.includes(response.error?.message ?? "")) setRefused(response.error ?? {});
        else toast.error(getFriendlyErrorMessage(t, response.error));
    };

    return (
        <main className="flex min-h-screen flex-col items-center justify-center bg-bg px-5 py-10 text-text">
            <div className="flex w-full max-w-[420px] flex-col gap-5" data-testid="agent-consent">
                <BrandMark size={32} withWordmark className="text-accent" />

                {refused && (
                    <>
                        <FormNotice
                            tone="error"
                            title={t("AgentConsentRefusedTitle")}
                            message={`${
                                REFUSALS.includes(refused.message ?? "")
                                    ? t(`AgentConsentRefused_${refused.message}`)
                                    : getFriendlyErrorMessage(t, refused)
                            } ${t("AgentConsentStartOver")}`}
                        />
                        <Button
                            text={t("AgentConsentHome")}
                            mode="tonal"
                            size="medium"
                            type="button"
                            onClick={() => navigate("/dashboard")}
                            testId="agent-consent-home"
                        />
                    </>
                )}

                {!refused && !asking && <Shimmer lines={["w-3/5", "w-full", "w-4/5"]} label={t("AgentConsentSignInTitle")} />}

                {!refused && asking && (
                    <>
                        <div>
                            <h1 className="break-words text-xl font-semibold tracking-[-0.015em] text-text">
                                {t("AgentConsentTitle", { app: asking.app })}
                            </h1>
                            <p className="mt-1.5 text-[13px] leading-snug text-text-2" data-testid="agent-consent-returns">
                                {t(asking.local ? "AgentConsentReturnsLocal" : "AgentConsentReturns", {
                                    host: asking.returnsTo,
                                })}
                            </p>
                            {name && <p className="mt-1.5 text-[13px] text-text-2">{t("AgentConsentAs", { name })}</p>}
                        </div>

                        <fieldset disabled={busy} className="flex flex-col gap-2">
                            <legend className="mb-2 text-sm font-semibold text-text">{t("AgentConsentLevel")}</legend>
                            {[true, false].map((choice) => (
                                <label
                                    key={String(choice)}
                                    className={`flex cursor-pointer items-start gap-3 rounded-control border px-3 py-2.5 ${
                                        write === choice ? "border-accent bg-accent-soft" : "border-border bg-surface"
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name={levels}
                                        checked={write === choice}
                                        onChange={() => setWrite(choice)}
                                        data-testid={choice ? "agent-consent-write" : "agent-consent-read"}
                                        className="mt-1 accent-accent"
                                    />
                                    <span>
                                        <span className="block text-sm font-semibold text-text">
                                            {t(choice ? "AgentConsentWrite" : "AgentConsentRead")}
                                        </span>
                                        <span className="block text-[13px] leading-snug text-text-2">
                                            {t(choice ? "AgentConsentWriteDetail" : "AgentConsentReadDetail")}
                                        </span>
                                    </span>
                                </label>
                            ))}
                        </fieldset>

                        {asking.outsideApps.length > 0 && (
                            <label className="flex cursor-pointer items-start gap-3">
                                <input
                                    type="checkbox"
                                    checked={outsideApps}
                                    disabled={busy}
                                    onChange={(event) => setOutsideApps(event.target.checked)}
                                    data-testid="agent-consent-outside"
                                    className="mt-1 accent-accent"
                                />
                                <span>
                                    <span className="block text-sm font-semibold text-text">
                                        {t("AgentConsentOutside", { apps: asking.outsideApps.join(", ") })}
                                    </span>
                                    <span className="block text-[13px] leading-snug text-text-2">
                                        {t("AgentConsentOutsideDetail")}
                                    </span>
                                </span>
                            </label>
                        )}

                        <p className="text-[12.5px] leading-snug text-text-2">
                            {t("AgentConsentPrivacy")} {t("AgentConsentUndo")}
                        </p>

                        <div className="flex flex-wrap gap-2">
                            <Button
                                text={t(busy ? "AgentConsentAllowing" : "AgentConsentAllow")}
                                mode="primary"
                                size="medium"
                                type="button"
                                disabled={busy}
                                onClick={() => void answer(true)}
                                testId="agent-consent-allow"
                            />
                            <Button
                                text={t("AgentConsentDeny")}
                                mode="ghost"
                                size="medium"
                                type="button"
                                disabled={busy}
                                onClick={() => void answer(false)}
                                testId="agent-consent-deny"
                            />
                        </div>
                    </>
                )}
            </div>
        </main>
    );
}
