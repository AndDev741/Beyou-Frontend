import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useIsDesktop } from "../../hooks/useIsDesktop";
import { useAssistantInbox } from "../connections/useAssistantInbox";
import AgentChatView from "./AgentChatView";
import { useAgentChat } from "./useAgentChat";

type AgentPanelProps = {
    open: boolean;
    onClose: () => void;
    /** The panel over the whole screen, for a long conversation or a full approvals tray. */
    fullScreen: boolean;
    onToggleFullScreen: () => void;
};

/**
 * The assistant, behind the bubble. One conversation in two sizes:
 *
 * - the panel: on a phone a sheet at 86% anchored to the bottom, on desktop a full-height
 *   column on the right, which leaves the page the conversation is about in view;
 * - full screen: the same panel over everything, for when the conversation is the work.
 *
 * Full screen was removed once, when it was a centred overlay and the only roomy size. It is
 * back as a choice the person makes with a button in the header, and the side panel stays the
 * size the bubble opens in. For a few hours on 2026-12-11 the chat also had a page of its own
 * (`/assistant`, with a sidebar item); that made two entries to one assistant and was folded
 * into this.
 *
 * Stays mounted once opened so the conversation survives page changes. The conversation lives
 * in `useAgentChat` and is drawn by `AgentChatView`. What is left here is the shell (animated,
 * sized, Escape, the scroll lock) and what the assistant carries besides the thread
 * (`useAssistantInbox`). The hooks are called out here, above `AnimatePresence`, so closing
 * the panel hides the view and keeps the state.
 */
function AgentPanel({ open, onClose, fullScreen, onToggleFullScreen }: AgentPanelProps) {
    const { t } = useTranslation();
    const reducedMotion = useReducedMotion();
    const isDesktop = useIsDesktop();
    // An internal link the agent suggested navigates AND closes the panel: see `beforeNavigate`.
    const chat = useAgentChat({ visible: open, beforeNavigate: onClose });
    const inbox = useAssistantInbox(chat, open);

    // Escape steps back one size at a time: full screen to the panel, the panel to the bubble.
    // A dialog open on top (Connected apps, a delete confirmation) takes the key for itself.
    const dialogOnTop = inbox.modalOpen || chat.confirm !== null;
    useEffect(() => {
        if (!open || dialogOnTop) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            if (fullScreen) onToggleFullScreen();
            else onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [open, dialogOnTop, fullScreen, onClose, onToggleFullScreen]);

    /**
     * Whenever the panel covers the screen the page behind must not scroll under it: always
     * on a phone, and on desktop in full screen. As a desktop side column the page stays
     * visible, so locking the scroll there would take away something that works.
     */
    const coversScreen = fullScreen || !isDesktop;
    useEffect(() => {
        if (!open || !coversScreen) return;
        const previous = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = previous;
        };
    }, [open, coversScreen]);

    return (
        <>
            <AnimatePresence>
                {open && (
                    <motion.div
                        role="dialog"
                        aria-label={t("AiAssistant")}
                        aria-modal={fullScreen || undefined}
                        data-testid="assistant-panel"
                        data-fullscreen={fullScreen}
                        initial={{ opacity: 0, scale: reducedMotion ? 1 : 0.92, y: reducedMotion ? 0 : 12 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: reducedMotion ? 1 : 0.92, y: reducedMotion ? 0 : 12 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        style={{ transformOrigin: "right center" }}
                        className={`fixed z-50 flex flex-col overflow-hidden bg-surface text-text shadow-2xl shadow-black/20 ${
                            fullScreen
                                ? "inset-0"
                                : // Phone: a sheet at 86% of the screen, anchored bottom.
                                  // Desktop: a full-height side panel against the right. The
                                  // floating 440px popover was short on room to talk and
                                  // still covered a corner of the content.
                                  "inset-x-0 bottom-0 top-[8%] rounded-t-card lg:inset-y-0 lg:left-auto lg:right-0 lg:w-[520px] lg:rounded-none lg:border-l lg:border-border"
                        }`}
                    >
                        <AgentChatView
                            chat={chat}
                            variant={fullScreen ? "full" : "panel"}
                            onClose={onClose}
                            onToggleFullScreen={onToggleFullScreen}
                            headerActions={inbox.headerActions}
                            above={inbox.above}
                        />
                    </motion.div>
                )}
            </AnimatePresence>
            {inbox.modal}
        </>
    );
}

export default AgentPanel;
