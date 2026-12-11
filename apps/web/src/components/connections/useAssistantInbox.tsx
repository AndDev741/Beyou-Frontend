import { useEffect, useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { Plug, Sparkles } from "lucide-react";
import { markAgentHomeSeen } from "@beyou/api/connections/connectionsApi";
import { getFriendlyErrorMessage } from "@beyou/api/apiError";
import Button from "../Button";
import Modal from "../modals/Modal";
import AiPrivacyNotice from "../agent/AiPrivacyNotice";
import type { AgentChatController } from "../agent/useAgentChat";
import ApprovalsTray from "./ApprovalsTray";
import ConnectedApps, { FIRST_CONNECT_LEVELS } from "./ConnectedApps";
import { refreshConnections, refreshInbox, setHome, startGoogleTrip, useInbox } from "./connectionsStore";
import { useDismissed } from "../../hooks/useDismissed";

type AssistantInbox = {
    /** Sits above the thread: the unread note, the call to connect Google, the approvals tray. */
    above: ReactNode | undefined;
    /** The "Connected apps" button for the chat header. */
    headerActions: ReactNode;
    /** The Connected apps dialog. Render it once, anywhere inside the panel. */
    modal: ReactNode;
    /** True while the Connected apps dialog is open, so the panel leaves Escape to it. */
    modalOpen: boolean;
};

/**
 * What the assistant carries besides the conversation: the note it left on its own, the call
 * to connect Google while it is not connected, the tray of things waiting for a yes or a no,
 * and the way into Connected apps.
 *
 * It lived on the `/assistant` page while the chat had a page of its own. The assistant is one
 * thing again, the panel behind the bubble, so the panel draws all of it in both of its sizes.
 */
export function useAssistantInbox(chat: AgentChatController, open: boolean): AssistantInbox {
    const { t } = useTranslation();
    const { approvals, home, inboxFailed, connections } = useInbox();
    const [appsOpen, setAppsOpen] = useState(false);
    const [connecting, setConnecting] = useState(false);
    const [connectDismissed, dismissConnect] = useDismissed("assistant-connect-google");
    const titleId = useId();

    // Read again on every open: the assistant's own pass runs while nobody is looking, and
    // Google can drop a grant at any time.
    useEffect(() => {
        if (!open) return;
        void refreshInbox(t);
        void refreshConnections(t);
    }, [open, t]);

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
                        aria-labelledby={`${titleId}-connect`}
                        data-testid="assistant-connect"
                        className="flex flex-col gap-2 rounded-card border border-border bg-bg px-3.5 py-3"
                    >
                        <h3 id={`${titleId}-connect`} className="text-[14.5px] font-semibold text-text">
                            {t("AssistantConnectTitle")}
                        </h3>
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

    const headerActions = (
        <button
            type="button"
            onClick={() => setAppsOpen(true)}
            aria-label={t("ConnectionsOpen")}
            title={t("ConnectionsOpen")}
            data-testid="assistant-connections-open"
            className="rounded-control p-2 text-text transition-colors duration-150 hover:bg-accent/10"
        >
            <Plug size={18} aria-hidden="true" />
        </button>
    );

    const modal = (
        <Modal isOpen={appsOpen} onClose={() => setAppsOpen(false)} labelledBy={titleId} className="max-w-lg">
            <h2 id={titleId} className="text-[17px] font-semibold tracking-[-0.01em] text-text">
                {t("ConnectionsTitle")}
            </h2>
            <p className="mb-4 mt-1 text-[13px] leading-snug text-text-2">{t("ConnectionsIntro")}</p>
            <ConnectedApps />
            <div className="mt-5 flex justify-end">
                <Button text={t("Close")} mode="ghost" size="small" type="button" onClick={() => setAppsOpen(false)} />
            </div>
        </Modal>
    );

    return { above, headerActions, modal, modalOpen: appsOpen };
}
