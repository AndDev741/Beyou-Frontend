import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { completeBefreeConnection } from "@beyou/api/connections/connectionsApi";
import { getFriendlyErrorMessage } from "@beyou/api/apiError";
import { befreeErrorKey } from "@beyou/state/connections/befreeRules";
import axios from "../../services/axiosConfig";
import { setConnections } from "./connectionsStore";
import { isBefreeDenied, type BefreeConnectAnswer } from "./befreeConnectReturn";
import { ASSISTANT_ROUTE as ASSISTANT } from "../agent/assistantRoute";

/**
 * A browser back from beFree: finish the connection with this session, then go to the
 * assistant. The twin of the return from Google, and it runs under the same two conditions:
 * `App` mounts no route until the boot refresh has answered, and the effect runs once (the
 * ref survives StrictMode's second pass, and a "cancelled" flag would stop the navigation).
 *
 * There is no phone branch. beFree is connected on the web only.
 */
export default function BefreeConnectReturn({ answer }: { answer: BefreeConnectAnswer }) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const started = useRef(false);

    useEffect(() => {
        if (started.current) return;
        started.current = true;

        const signedIn = Boolean(axios.defaults.headers.common.Authorization);

        if (!answer.code) {
            // Saying no at beFree is a choice, so the message is calm and not an error.
            if (isBefreeDenied(answer)) toast.info(t("BefreeReturnDenied"));
            else toast.error(t("BefreeReturnFailed"));
            navigate(signedIn ? ASSISTANT : "/", { replace: true });
            return;
        }
        if (!signedIn) {
            toast.error(t("BefreeReturnSignedOut"));
            navigate("/", { replace: true });
            return;
        }

        void completeBefreeConnection(answer.code, answer.state, t).then((response) => {
            if (response.success) {
                setConnections(response.success);
                // `replace`, so Back does not land on an address holding a spent code.
                navigate(`${ASSISTANT}?connected=befree`, { replace: true });
                return;
            }
            const error = response.error?.errorKey
                ? { ...response.error, errorKey: befreeErrorKey(response.error.errorKey) }
                : response.error;
            toast.error(`${t("BefreeReturnFailed")} ${getFriendlyErrorMessage(t, error)}`);
            navigate(ASSISTANT, { replace: true });
        });
    }, [answer, navigate, t]);

    return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-bg text-text" data-testid="befree-return">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-border border-t-transparent" />
            <p role="status" className="text-sm text-text-2">
                {t("BefreeReturnConnecting")}
            </p>
        </div>
    );
}
