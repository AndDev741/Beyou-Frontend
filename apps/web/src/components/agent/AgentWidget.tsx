import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { useLocation } from "react-router-dom";
import { useReducedMotion } from "framer-motion";
import { Sparkles } from "lucide-react";
import type { RootState } from "@beyou/state/rootReducer";
import { onAgentPanelOpen } from "./agentPanelBus";

// Lazy: react-markdown and the whole chat surface stay out of the boot
// bundle until the first FAB click.
const AgentPanel = lazy(() => import("./AgentPanel"));

/** The chat as a page. There the page is the conversation, and this widget steps aside. */
export const ASSISTANT_ROUTE = "/assistant";

/**
 * Global AI assistant entry point, mounted once inside ProtectedRoute so it
 * follows the user across every authenticated page. The panel stays mounted
 * after the first open — navigating or closing never loses the conversation.
 */
function AgentWidget() {
    const { t } = useTranslation();
    const reducedMotion = useReducedMotion();
    const isTutorialCompleted = useSelector(
        (state: RootState) => state.perfil.isTutorialCompleted,
    );
    const [open, setOpen] = useState(false);
    const [hasOpened, setHasOpened] = useState(false);
    const onAssistantPage = useLocation().pathname === ASSISTANT_ROUTE;

    const openPanel = () => {
        setHasOpened(true);
        setOpen(true);
    };

    /**
     * On /assistant the page is the chat: no bubble, and nothing opens the panel over it.
     *
     * Arriving closes the panel and leaves it mounted, so a reply it was still receiving is
     * not cut off. Leaving unmounts it. The page and the panel each hold their own copy of the
     * conversation, and after a visit to the page the panel's copy is the old one; unmounted,
     * its next open reads the list again and resumes the conversation the page just had.
     */
    const wasOnAssistantPage = useRef(onAssistantPage);
    useEffect(() => {
        if (onAssistantPage) setOpen(false);
        else if (wasOnAssistantPage.current) setHasOpened(false);
        wasOnAssistantPage.current = onAssistantPage;
    }, [onAssistantPage]);

    // The bottom bar's centre button is the phone trigger; it asks for the
    // panel through an event because the state lives here.
    //
    // The subscription is gated on the tutorial too, not just the render: a tap
    // during onboarding used to set `open` silently, and the chat popped by
    // itself the moment the tutorial finished. Mirrors the native widget.
    useEffect(() => {
        if (!isTutorialCompleted || onAssistantPage) return;
        return onAgentPanelOpen(openPanel);
    }, [isTutorialCompleted, onAssistantPage]);

    // Hidden until onboarding finishes: the tutorial (manual or AI) should own
    // the user's attention, and the AI wizard already covers assisted setup.
    if (!isTutorialCompleted) {
        return null;
    }

    return (
        <>
            {hasOpened && (
                <Suspense fallback={null}>
                    <AgentPanel open={open} onClose={() => setOpen(false)} />
                </Suspense>
            )}

            {/* The FAB hides while the panel is open so the chat owns that corner, and on
                /assistant, where the page already is the chat. */}
            {!open && !onAssistantPage && (
                <button
                    type="button"
                    aria-label={t("OpenAssistant")}
                    onClick={openPanel}
                    data-tutorial-id="agent-fab"
                    className="fixed bottom-20 right-4 z-[60] hidden h-14 w-14 items-center
                    justify-center rounded-full bg-accent text-on-accent shadow-lg shadow-accent/40
                    transition-transform duration-200 hover:scale-105 active:scale-95
                    lg:bottom-6 lg:right-6 lg:flex"
                >
                    {!reducedMotion && (
                        <span
                            aria-hidden
                            className="absolute inset-0 animate-agent-breathe rounded-full bg-accent"
                        />
                    )}
                    <span className="relative">
                        <Sparkles size={24} />
                    </span>
                </button>
            )}
        </>
    );
}

export default AgentWidget;
