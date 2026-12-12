import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { completeNotionConnection } from "@beyou/api/connections/connectionsApi";
import { getFriendlyErrorMessage } from "@beyou/api/apiError";
import { notionErrorKey } from "@beyou/state/connections/notionRules";
import axios from "../../services/axiosConfig";
import { setConnections } from "./connectionsStore";
import { isNotionDenied, type NotionConnectAnswer } from "./notionConnectReturn";
import { ASSISTANT_ROUTE as ASSISTANT } from "../agent/assistantRoute";

/**
 * A browser back from Notion: finish the connection with this session, then go to the
 * assistant. The twin of the returns from Google and beFree, and it runs under the same two
 * conditions: `App` mounts no route until the boot refresh has answered, and the effect runs
 * once (the ref survives StrictMode's second pass, and a "cancelled" flag would stop the
 * navigation).
 *
 * There is no phone branch. Notion is connected on the web only.
 */
export default function NotionConnectReturn({ answer }: { answer: NotionConnectAnswer }) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const started = useRef(false);

    useEffect(() => {
        if (started.current) return;
        started.current = true;

        const signedIn = Boolean(axios.defaults.headers.common.Authorization);

        if (!answer.code) {
            // Saying no at Notion is a choice, so the message is calm and not an error.
            if (isNotionDenied(answer)) toast.info(t("NotionReturnDenied"));
            else toast.error(t("NotionReturnFailed"));
            navigate(signedIn ? ASSISTANT : "/", { replace: true });
            return;
        }
        if (!signedIn) {
            toast.error(t("NotionReturnSignedOut"));
            navigate("/", { replace: true });
            return;
        }

        void completeNotionConnection(answer.code, answer.state, answer.iss, t).then((response) => {
            if (response.success) {
                setConnections(response.success);
                // `replace`, so Back does not land on an address holding a spent code.
                navigate(`${ASSISTANT}?connected=notion`, { replace: true });
                return;
            }
            const error = response.error?.errorKey
                ? { ...response.error, errorKey: notionErrorKey(response.error.errorKey) }
                : response.error;
            toast.error(`${t("NotionReturnFailed")} ${getFriendlyErrorMessage(t, error)}`);
            navigate(ASSISTANT, { replace: true });
        });
    }, [answer, navigate, t]);

    return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-bg text-text" data-testid="notion-return">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-border border-t-transparent" />
            <p role="status" className="text-sm text-text-2">
                {t("NotionReturnConnecting")}
            </p>
        </div>
    );
}
