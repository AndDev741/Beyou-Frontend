import { useEffect } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";

/** The address of the assistant in full screen. Mail links and the return from Google use it. */
export const ASSISTANT_ROUTE = "/assistant";

/** What the return from Google adds to the address, so it can be said once that it worked. */
const CONNECTED_PARAM = "connected";

const OPEN_FULL_SCREEN = { assistant: "full" } as const;

/** True for a link to `/assistant` itself, whatever query or hash follows it. */
export function isAssistantAddress(href: string): boolean {
    return href.split(/[?#]/, 1)[0].replace(/\/+$/, "") === ASSISTANT_ROUTE;
}

/** True for the navigation state `AssistantRedirect` leaves for the widget to spend. */
export function wantsAssistantFullScreen(state: unknown): boolean {
    return typeof state === "object" && state !== null && (state as { assistant?: unknown }).assistant === "full";
}

/**
 * `/assistant` is an address, with no page behind it. The assistant is the panel behind the
 * bubble on every page; coming here lands on the dashboard and asks that panel to open in full
 * screen. The request travels in the navigation state and `AgentWidget` spends it.
 *
 * Until the tutorial is done the widget ignores the request, so a new account simply lands on
 * the dashboard, where the tutorial is anchored.
 */
export default function AssistantRedirect() {
    const { t } = useTranslation();
    const [searchParams] = useSearchParams();
    const justConnected = searchParams.get(CONNECTED_PARAM) === "google";

    // Back from Google with the connection made: say so once. The address is replaced by the
    // redirect below, so a reload or the back button does not say it again.
    useEffect(() => {
        if (justConnected) toast.success(t("AssistantConnectedOnce"), { toastId: "google-connected" });
    }, [justConnected, t]);

    return <Navigate to="/dashboard" replace state={OPEN_FULL_SCREEN} />;
}
