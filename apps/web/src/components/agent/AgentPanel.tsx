import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useIsDesktop } from "../../hooks/useIsDesktop";
import AgentChatView from "./AgentChatView";
import { useAgentChat } from "./useAgentChat";

type AgentPanelProps = {
    open: boolean;
    onClose: () => void;
};

/**
 * The chat surface behind the FAB. Two shells, same content: phone = a sheet at
 * 86% anchored to the bottom, desktop = a full-height side panel on the right.
 * Fullscreen mode is gone — the side panel already gives room to talk, and the
 * centred overlay hid the very page the conversation is about.
 * Stays mounted once opened so the conversation survives page changes.
 *
 * The conversation itself lives in `useAgentChat` and is drawn by `AgentChatView`, which the
 * `/assistant` page uses too. What is left here is what makes it a panel: the animated shell,
 * Escape, and the scroll lock on phones. The hook is called out here, above `AnimatePresence`,
 * so closing the panel hides the view and keeps the state.
 */
function AgentPanel({ open, onClose }: AgentPanelProps) {
    const { t } = useTranslation();
    const reducedMotion = useReducedMotion();
    const isDesktop = useIsDesktop();
    // An internal link the agent suggested navigates AND closes the panel: see `beforeNavigate`.
    const chat = useAgentChat({ visible: open, beforeNavigate: onClose });

    useEffect(() => {
        if (!open) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [open, onClose]);

    /**
     * On a phone the panel is a sheet that covers the screen: the page behind
     * must not scroll under it. On desktop it is a side column and the page stays
     * visible, so locking the scroll there would take away something that works.
     */
    useEffect(() => {
        if (!open || isDesktop) return;
        const previous = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = previous;
        };
    }, [open, isDesktop]);

    return (
        <AnimatePresence>
            {open && (
                <motion.div
                    role="dialog"
                    aria-label={t("AiAssistant")}
                    initial={{ opacity: 0, scale: reducedMotion ? 1 : 0.92, y: reducedMotion ? 0 : 12 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: reducedMotion ? 1 : 0.92, y: reducedMotion ? 0 : 12 }}
                    transition={{ duration: 0.18, ease: "easeOut" }}
                    style={{ transformOrigin: "right center" }}
                    // Phone: a sheet at 86% of the screen, anchored bottom.
                    // Desktop: a full-height side panel against the right —
                    // the floating 440px popover was short on room to talk
                    // and still covered a corner of the content.
                    className="fixed inset-x-0 bottom-0 top-[8%] z-50 flex flex-col overflow-hidden
                    rounded-t-card bg-surface text-text shadow-2xl shadow-black/20
                    lg:inset-y-0 lg:left-auto lg:right-0 lg:w-[520px] lg:rounded-none
                    lg:border-l lg:border-border"
                >
                    <AgentChatView chat={chat} variant="panel" onClose={onClose} />
                </motion.div>
            )}
        </AnimatePresence>
    );
}

export default AgentPanel;
