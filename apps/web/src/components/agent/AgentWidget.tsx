import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import { useReducedMotion } from "framer-motion";
import { Sparkles } from "lucide-react";
import type { RootState } from "@beyou/state/rootReducer";
import { hasUnreadNote, pendingCount, useInbox } from "../connections/connectionsStore";
import { onAgentPanelOpen } from "./agentPanelBus";
import { wantsAssistantFullScreen } from "./assistantRoute";

// Lazy: react-markdown and the whole chat surface stay out of the boot
// bundle until the first FAB click.
const AgentPanel = lazy(() => import("./AgentPanel"));

/** The size the person last chose for the panel, so the bubble opens it the same way again. */
const FULL_SCREEN_KEY = "beyou-assistant-fullscreen";

// Guarded like the sidebar's: a browser with storage blocked throws SecurityError, and an
// unguarded read in a state initializer takes down every authenticated page.
const readFullScreen = (): boolean => {
    try {
        return window.localStorage.getItem(FULL_SCREEN_KEY) === "1";
    } catch {
        return false;
    }
};

const writeFullScreen = (value: boolean) => {
    try {
        window.localStorage.setItem(FULL_SCREEN_KEY, value ? "1" : "0");
    } catch {
        // The choice then lasts for this visit only.
    }
};

/**
 * The assistant's one entry point, mounted once inside ProtectedRoute so it follows the
 * person across every authenticated page. The panel stays mounted after the first open, so
 * navigating or closing never loses the conversation.
 *
 * It opens three ways: the bubble (desktop), the bottom bar's centre button (phones, through
 * `agentPanelBus`), and the `/assistant` address, which lands on the dashboard and asks for
 * the panel in full screen (`assistantRoute`).
 */
function AgentWidget() {
    const { t } = useTranslation();
    const reducedMotion = useReducedMotion();
    const isTutorialCompleted = useSelector(
        (state: RootState) => state.perfil.isTutorialCompleted,
    );
    const [open, setOpen] = useState(false);
    const [hasOpened, setHasOpened] = useState(false);
    const [fullScreen, setFullScreen] = useState(readFullScreen);
    const location = useLocation();
    const navigate = useNavigate();

    // What waits in the assistant, on the bubble itself: approvals to decide, or a note
    // nobody opened. The same store the tray and the chat cards read.
    const inbox = useInbox();
    const waiting = pendingCount(inbox);
    const badge = waiting > 0 || hasUnreadNote(inbox);

    const openPanel = useCallback(() => {
        setHasOpened(true);
        setOpen(true);
    }, []);

    const toggleFullScreen = useCallback(() => {
        setFullScreen((current) => {
            writeFullScreen(!current);
            return !current;
        });
    }, []);

    // Someone came through `/assistant`. The request rides in the navigation state, which is
    // still there whichever of the two components commits first. It is spent here: cleared at
    // once, so a reload or the back button does not open the assistant again. This open does
    // not overwrite the remembered size, which is the person's own choice with the button.
    const fullScreenRequested = wantsAssistantFullScreen(location.state);
    useEffect(() => {
        if (!fullScreenRequested) return;
        navigate(`${location.pathname}${location.search}${location.hash}`, { replace: true, state: null });
        if (!isTutorialCompleted) return;
        setFullScreen(true);
        openPanel();
    }, [fullScreenRequested, isTutorialCompleted, location.pathname, location.search, location.hash, navigate, openPanel]);

    // The bottom bar's centre button is the phone trigger; it asks for the
    // panel through an event because the state lives here.
    //
    // The subscription is gated on the tutorial too, not just the render: a tap
    // during onboarding used to set `open` silently, and the chat popped by
    // itself the moment the tutorial finished. Mirrors the native widget.
    useEffect(() => {
        if (!isTutorialCompleted) return;
        return onAgentPanelOpen(openPanel);
    }, [isTutorialCompleted, openPanel]);

    // Hidden until onboarding finishes: the tutorial (manual or AI) should own
    // the user's attention, and the AI wizard already covers assisted setup.
    if (!isTutorialCompleted) {
        return null;
    }

    return (
        <>
            {hasOpened && (
                <Suspense fallback={null}>
                    <AgentPanel
                        open={open}
                        onClose={() => setOpen(false)}
                        fullScreen={fullScreen}
                        onToggleFullScreen={toggleFullScreen}
                    />
                </Suspense>
            )}

            {/* The FAB hides while the panel is open so the chat owns that corner. */}
            {!open && (
                <button
                    type="button"
                    aria-label={badge ? t("NavAssistantWaiting") : t("OpenAssistant")}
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
                    {badge && (
                        // A number while approvals wait, a bare dot for an unread note.
                        <span
                            aria-hidden="true"
                            data-testid="assistant-badge"
                            data-count={waiting}
                            className={`absolute -right-0.5 -top-0.5 flex items-center justify-center rounded-full border-2 border-surface bg-danger text-[11px] font-bold leading-none text-on-accent ${
                                waiting > 0 ? "h-5 min-w-5 px-1" : "h-3.5 w-3.5"
                            }`}
                        >
                            {waiting > 0 ? waiting : ""}
                        </span>
                    )}
                </button>
            )}
        </>
    );
}

export default AgentWidget;
