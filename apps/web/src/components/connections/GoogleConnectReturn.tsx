import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { completeGoogleConnection } from "@beyou/api/connections/connectionsApi";
import { getFriendlyErrorMessage } from "@beyou/api/apiError";
import axios from "../../services/axiosConfig";
import { leaveTo } from "../../utils/leaveTo";
import AuthShell from "../authentication/AuthShell";
import { setConnections } from "./connectionsStore";
import { googleConnectDeepLink, isDenied, type GoogleConnectAnswer } from "./googleConnectReturn";
import { ASSISTANT_ROUTE as ASSISTANT } from "../agent/assistantRoute";

/**
 * A browser back from Google: finish the connection with this session, then go to the
 * assistant, which is the dashboard with the assistant's panel open in full screen.
 *
 * "Wait for the session" is already done by the time this renders. `App` mounts no route
 * until the boot refresh has answered, so the access token is either back in the axios
 * defaults or it is not coming. Without one there is nobody to connect Google to: the address
 * is cleaned, which puts the sign-in form on screen, and a line says what to do.
 *
 * Runs once. The ref survives StrictMode's second effect pass, and there is deliberately no
 * "cancelled" flag: the first pass's cleanup would set it and the navigation would never
 * happen, leaving the spinner up for good.
 */
function WebReturn({ answer }: { answer: GoogleConnectAnswer }) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const started = useRef(false);

    useEffect(() => {
        if (started.current) return;
        started.current = true;

        const signedIn = Boolean(axios.defaults.headers.common.Authorization);

        if (!answer.code) {
            // Saying no at Google is a choice, so the message is calm and not an error.
            if (isDenied(answer)) toast.info(t("GoogleReturnDenied"));
            else toast.error(t("GoogleReturnFailed"));
            navigate(signedIn ? ASSISTANT : "/", { replace: true });
            return;
        }
        if (!signedIn) {
            toast.error(t("GoogleReturnSignedOut"));
            navigate("/", { replace: true });
            return;
        }

        void completeGoogleConnection(answer.code, answer.state, t).then((response) => {
            if (response.success) {
                setConnections(response.success);
                // `replace`, so Back does not land on an address holding a spent code.
                navigate(`${ASSISTANT}?connected=google`, { replace: true });
                return;
            }
            toast.error(`${t("GoogleReturnFailed")} ${getFriendlyErrorMessage(t, response.error)}`);
            navigate(ASSISTANT, { replace: true });
        });
    }, [answer, navigate, t]);

    return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-bg text-text" data-testid="google-return-web">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-border border-t-transparent" />
            <p role="status" className="text-sm text-text-2">
                {t("GoogleReturnConnecting")}
            </p>
        </div>
    );
}

/**
 * A phone's browser back from Google. The connection belongs to the app's session, not to
 * this browser's, so all this page does is hand the answer over: one button whose address is
 * the app's deep link, tried once on its own as the page opens.
 */
function PhoneReturn({ answer }: { answer: GoogleConnectAnswer }) {
    const { t } = useTranslation();
    const link = googleConnectDeepLink(answer);
    const tried = useRef(false);

    useEffect(() => {
        if (tried.current) return;
        tried.current = true;
        leaveTo(link);
    }, [link]);

    return (
        <AuthShell
            variant="status"
            title={t("GoogleReturnPhoneTitle")}
            subtitle={t(answer.code ? "GoogleReturnPhoneBody" : "GoogleReturnPhoneDenied")}
        >
            <a
                href={link}
                data-testid="google-return-app"
                className="mt-6 flex h-11 w-full items-center justify-center rounded-control bg-accent px-6 text-base font-semibold text-on-accent transition-colors duration-200 hover:bg-accent-strong"
            >
                {t("GoogleReturnToApp")}
            </a>
            <p className="mt-4 text-center text-[12.5px] leading-snug text-text-3">{t("GoogleReturnPhoneHint")}</p>
        </AuthShell>
    );
}

/** Where Google's answer to a Connected apps consent trip is handled, for either client. */
export default function GoogleConnectReturn({ answer }: { answer: GoogleConnectAnswer }) {
    return answer.client === "MOBILE" ? <PhoneReturn answer={answer} /> : <WebReturn answer={answer} />;
}
