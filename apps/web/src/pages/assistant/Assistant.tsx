import { useEffect, useId, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { Plug, Sparkles } from "lucide-react";
import { markAgentHomeSeen } from "@beyou/api/connections/connectionsApi";
import { getFriendlyErrorMessage } from "@beyou/api/apiError";
import type { RootState } from "@beyou/state/rootReducer";
import useAuthGuard from "../../components/useAuthGuard";
import Button from "../../components/Button";
import Modal from "../../components/modals/Modal";
import { useNoDesktopSpacer } from "../../components/shell/desktopSpacer";
import AgentChatView from "../../components/agent/AgentChatView";
import AiPrivacyNotice from "../../components/agent/AiPrivacyNotice";
import { useAgentChat } from "../../components/agent/useAgentChat";
import ApprovalsTray from "../../components/connections/ApprovalsTray";
import ConnectedApps, { FIRST_CONNECT_LEVELS } from "../../components/connections/ConnectedApps";
import {
    refreshConnections,
    refreshInbox,
    setHome,
    startGoogleTrip,
    useInbox,
} from "../../components/connections/connectionsStore";
import { useDismissed } from "../../hooks/useDismissed";

/** What the return from Google puts in the address so this page can say it worked, once. */
const CONNECTED_PARAM = "connected";

/**
 * The assistant as a page, and the app's first screen once onboarding is done.
 *
 * The conversation is the same one the side panel shows (`useAgentChat` + `AgentChatView`).
 * What the page adds sits above the thread: the note the assistant left on its own, the call
 * to connect Google while it is not connected, and the tray of things waiting for a yes or a
 * no. "Connected apps" opens from the header.
 */
function AssistantPage() {
    useAuthGuard();
    // The composer is the bottom of this page, and the assistant's bubble is not drawn here.
    useNoDesktopSpacer();

    const { t } = useTranslation();
    const chat = useAgentChat({ visible: true });
    const { approvals, home, inboxFailed, connections } = useInbox();
    const [searchParams, setSearchParams] = useSearchParams();
    const [appsOpen, setAppsOpen] = useState(false);
    const [connecting, setConnecting] = useState(false);
    const [connectDismissed, dismissConnect] = useDismissed("assistant-connect-google");
    const appsTitleId = useId();

    // Read again on every visit: the assistant's own pass runs while nobody is looking, and
    // Google can drop a grant at any time.
    useEffect(() => {
        void refreshInbox(t);
        void refreshConnections(t);
    }, [t]);

    // Back from Google with the connection made: say so once, then clean the address, so a
    // reload or the back button does not say it again.
    const justConnected = searchParams.get(CONNECTED_PARAM) === "google";
    useEffect(() => {
        if (!justConnected) return;
        toast.success(t("AssistantConnectedOnce"), { toastId: "google-connected" });
        const next = new URLSearchParams(searchParams);
        next.delete(CONNECTED_PARAM);
        setSearchParams(next, { replace: true });
    }, [justConnected, searchParams, setSearchParams, t]);

    const unread = home?.proactive.unread === true;
    const showConnect = !!connections && connections.available && !connections.google.connected && !connectDismissed;
    const showTray = approvals ? approvals.pending.length + approvals.recent.length > 0 : inboxFailed;

    const openNote = async () => {
        if (!home) return;
        const chatId = home.proactive.updatesChatId;
        if (chatId) {
            void chat.openChat(chatId);
            // The pass may have opened this conversation after the list was read.
            if (!chat.chats.some((item) => item.id === chatId)) void chat.reloadChats();
        }
        // The banner goes at once. If the server did not hear it, the next read brings it back.
        setHome({ ...home, proactive: { ...home.proactive, unread: false } });
        const response = await markAgentHomeSeen(t);
        if (response.success) setHome(response.success);
    };

    const connectGoogle = async () => {
        setConnecting(true);
        const error = await startGoogleTrip(
            { calendar: FIRST_CONNECT_LEVELS.GOOGLE_CALENDAR, gmail: FIRST_CONNECT_LEVELS.GMAIL },
            t,
        );
        // Only reached when the trip did not start; otherwise the tab is already leaving.
        if (error) {
            toast.error(getFriendlyErrorMessage(t, error));
            setConnecting(false);
        }
    };

    const above =
        unread || showConnect || showTray ? (
            <>
                {unread && (
                    <div
                        role="status"
                        data-testid="assistant-unread-note"
                        className="flex flex-wrap items-center gap-3 rounded-card border border-accent/50 bg-surface px-3.5 py-2.5"
                    >
                        <Sparkles size={16} aria-hidden="true" className="shrink-0 text-accent" />
                        <p className="min-w-0 flex-1 text-[13.5px] font-semibold text-text">{t("ProactiveUnreadBanner")}</p>
                        <Button
                            text={t("ProactiveUnreadOpen")}
                            mode="primary"
                            size="small"
                            type="button"
                            onClick={() => void openNote()}
                            testId="assistant-unread-open"
                        />
                    </div>
                )}

                {showConnect && (
                    <section
                        aria-labelledby={`${appsTitleId}-connect`}
                        data-testid="assistant-connect"
                        className="flex flex-col gap-2 rounded-card border border-border bg-bg px-3.5 py-3"
                    >
                        <h2 id={`${appsTitleId}-connect`} className="text-[14.5px] font-semibold text-text">
                            {t("AssistantConnectTitle")}
                        </h2>
                        <p className="text-[13px] leading-snug text-text-2">{t("AssistantConnectBody")}</p>
                        <AiPrivacyNotice messageKey="ConnectionsPrivacyNotice" testId="assistant-connect-privacy" />
                        <p className="text-[12.5px] leading-snug text-text-3">{t("ConnectionsGoogleWarning")}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                            <Button
                                text={t(connecting ? "ConnectionsConnecting" : "ConnectionsConnect")}
                                mode="primary"
                                size="small"
                                type="button"
                                disabled={connecting}
                                onClick={() => void connectGoogle()}
                                testId="assistant-connect-google"
                            />
                            <Button
                                text={t("Dismiss")}
                                mode="ghost"
                                size="small"
                                type="button"
                                onClick={dismissConnect}
                                testId="assistant-connect-dismiss"
                            />
                        </div>
                    </section>
                )}

                <ApprovalsTray />
            </>
        ) : undefined;

    return (
        // A fixed height, so the thread scrolls inside the page and the composer stays put. On
        // phones the shell's spacer (5rem) holds the room the bottom bar covers.
        <div
            className="flex h-[calc(100dvh-5rem)] w-full flex-col bg-surface text-text lg:h-dvh"
            data-testid="assistant-page"
        >
            <AgentChatView
                chat={chat}
                variant="page"
                above={above}
                headerActions={
                    <button
                        type="button"
                        onClick={() => setAppsOpen(true)}
                        aria-label={t("ConnectionsOpen")}
                        title={t("ConnectionsOpen")}
                        data-testid="assistant-connections-open"
                        className="flex items-center gap-1.5 rounded-control px-2 py-2 text-[13px] font-semibold text-text transition-colors duration-150 hover:bg-accent/10"
                    >
                        <Plug size={17} aria-hidden="true" />
                        <span className="hidden md:inline">{t("ConnectionsOpen")}</span>
                    </button>
                }
            />

            <Modal isOpen={appsOpen} onClose={() => setAppsOpen(false)} labelledBy={appsTitleId} className="max-w-lg">
                <h2 id={appsTitleId} className="text-[17px] font-semibold tracking-[-0.01em] text-text">
                    {t("ConnectionsTitle")}
                </h2>
                <p className="mb-4 mt-1 text-[13px] leading-snug text-text-2">{t("ConnectionsIntro")}</p>
                <ConnectedApps />
                <div className="mt-5 flex justify-end">
                    <Button text={t("Close")} mode="ghost" size="small" type="button" onClick={() => setAppsOpen(false)} />
                </div>
            </Modal>
        </div>
    );
}

/**
 * The gate in front of the page. Until the tutorial is done the assistant stays out of the
 * way everywhere (the bubble is hidden too, see `AgentWidget`), and the tutorial is anchored
 * on the dashboard, so that is where a new account goes whichever way it got here.
 */
export default function Assistant() {
    const isTutorialCompleted = useSelector((state: RootState) => state.perfil.isTutorialCompleted);
    if (!isTutorialCompleted) return <Navigate to="/dashboard" replace />;
    return <AssistantPage />;
}
