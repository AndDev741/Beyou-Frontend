import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, History, Maximize2, Minimize2, Pencil, Plus, Send, Sparkles, Trash2, X } from "lucide-react";
import Modal from "../modals/Modal";
import AgentSegments from "./AgentSegments";
import AgentPrivacyNotice from "./AgentPrivacyNotice";
import type { AgentChatController } from "./useAgentChat";

function TypingDots() {
    return (
        <div className="flex items-center gap-1.5 px-4 py-3.5" aria-hidden="true">
            {[0, 150, 300].map((delay) => (
                <span
                    key={delay}
                    // Theme colors are plain CSS-var strings, so Tailwind opacity
                    // modifiers (bg-accent/60) silently compile to NOTHING —
                    // use the solid color + opacity utility instead.
                    className="h-2 w-2 animate-bounce rounded-full bg-accent opacity-70"
                    style={{ animationDelay: `${delay}ms` }}
                />
            ))}
        </div>
    );
}

/** What the empty state says, per size. Full screen has the room to speak of mail and calendar too. */
const EMPTY_STATE = {
    panel: {
        title: "AgentEmptyTitle",
        subtitle: "AgentEmptySubtitle",
        suggestions: ["AgentSuggestion1", "AgentSuggestion2", "AgentSuggestion3"],
    },
    full: {
        title: "AssistantEmptyTitle",
        subtitle: "AssistantEmptySubtitle",
        suggestions: ["AssistantSuggestion1", "AssistantSuggestion2", "AssistantSuggestion3", "AssistantSuggestion4"],
    },
} as const;

type AgentChatViewProps = {
    chat: AgentChatController;
    /** `panel` is the side panel and the phone sheet; `full` is the same panel in full screen. */
    variant: "panel" | "full";
    /** Draws the close button. */
    onClose?: () => void;
    /** Draws the button that switches between the two sizes. */
    onToggleFullScreen?: () => void;
    /** Extra controls in the header, before history and new chat. */
    headerActions?: ReactNode;
    /** Sits between the header and the thread, and does not scroll away with the conversation. */
    above?: ReactNode;
};

/**
 * The chat as it is drawn: header, history drawer, thread, composer and the delete
 * confirmation. Everything it shows and does comes from `useAgentChat`; the shell around it
 * (a side panel, or the same panel over the whole screen) is the caller's.
 */
export default function AgentChatView({
    chat,
    variant,
    onClose,
    onToggleFullScreen,
    headerActions,
    above,
}: AgentChatViewProps) {
    const { t, i18n } = useTranslation();
    const reducedMotion = useReducedMotion();
    const {
        chats,
        activeChat,
        activeChatId,
        messages,
        input,
        setInput,
        isSending,
        streamSegments,
        historyOpen,
        setHistoryOpen,
        confirm,
        setConfirm,
        runConfirm,
        editingChatId,
        setEditingChatId,
        editingTitle,
        setEditingTitle,
        startRename,
        saveRename,
        bottomRef,
        inputRef,
        openChat,
        startNewChat,
        send,
        onInputKeyDown,
        goToPage,
    } = chat;

    const formatDay = (iso: string) =>
        new Date(iso).toLocaleDateString(i18n.language, { day: "2-digit", month: "short" });

    const empty = EMPTY_STATE[variant];
    const fullScreen = variant === "full";

    const chatList = (
        <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-1 overflow-y-auto overscroll-contain p-2">
                {chats.length === 0 && (
                    <p className="px-3 py-6 text-center text-sm text-text-2">{t("NoChatsYet")}</p>
                )}
                {chats.map((item) => (
                    <div
                        key={item.id}
                        className={`group flex items-center rounded-card transition-colors duration-150 ${
                            item.id === activeChatId
                                ? "bg-accent/10 shadow-[inset_3px_0_0_0_var(--primary)]"
                                : "hover:bg-accent/5"
                        }`}
                    >
                        {editingChatId === item.id ? (
                            <input
                                autoFocus
                                value={editingTitle}
                                maxLength={255}
                                onChange={(e) => setEditingTitle(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") saveRename(item.id);
                                    if (e.key === "Escape") setEditingChatId(null);
                                }}
                                onBlur={() => saveRename(item.id)}
                                className="min-w-0 flex-1 rounded-control border border-border bg-surface
                                px-3 py-2 text-sm text-text outline-none focus:border-border"
                            />
                        ) : (
                            <button
                                type="button"
                                onClick={() => openChat(item.id)}
                                className="flex min-w-0 flex-1 flex-col items-start gap-0.5 px-3 py-2.5 text-left"
                            >
                                <span className="w-full truncate text-sm font-medium">{item.title}</span>
                                <span className="text-xs text-text-2">{formatDay(item.updatedAt)}</span>
                            </button>
                        )}
                        {editingChatId === item.id ? (
                            <button
                                type="button"
                                aria-label={t("SaveTitle")}
                                title={t("SaveTitle")}
                                // onMouseDown (not onClick) so it fires before the input's onBlur.
                                onMouseDown={(e) => {
                                    e.preventDefault();
                                    saveRename(item.id);
                                }}
                                className="mr-1 rounded-control p-2 text-accent hover:bg-accent/10"
                            >
                                <Check size={16} />
                            </button>
                        ) : (
                            <button
                                type="button"
                                aria-label={t("RenameChat")}
                                title={t("RenameChat")}
                                onClick={() => startRename(item)}
                                className="rounded-control p-2 text-text-2 transition-colors duration-150 hover:text-accent"
                            >
                                <Pencil size={15} />
                            </button>
                        )}
                        <button
                            type="button"
                            aria-label={t("DeleteChat")}
                            title={t("DeleteChat")}
                            onClick={() => setConfirm({ kind: "chat", chat: item })}
                            className="mr-2 rounded-control p-2 text-text-2 transition-colors duration-150 hover:text-danger"
                        >
                            <Trash2 size={16} />
                        </button>
                    </div>
                ))}
            </div>
            {chats.length > 0 && (
                <button
                    type="button"
                    onClick={() => setConfirm({ kind: "all" })}
                    className="m-2 flex items-center justify-center gap-2 rounded-card border border-border
                    px-3 py-2 text-sm text-text-2 transition-colors duration-150 hover:text-danger"
                >
                    <Trash2 size={15} />
                    {t("ClearAllChats")}
                </button>
            )}
        </div>
    );

    const confirmDialog = confirm && (
        <Modal isOpen onClose={() => setConfirm(null)} labelledBy="agent-confirm-title" className="max-w-sm">
            <h2 id="agent-confirm-title" className="text-lg font-semibold">
                {confirm.kind === "all" ? t("ClearAllChats") : t("DeleteChat")}
            </h2>
            <p className="mt-2 text-sm text-text-2">
                {confirm.kind === "all"
                    ? t("ClearAllChatsConfirm")
                    : t("DeleteChatConfirm", { title: confirm.chat.title })}
            </p>
            <div className="mt-5 flex justify-end gap-2">
                <button
                    type="button"
                    onClick={() => setConfirm(null)}
                    className="rounded-card px-4 py-2 text-sm font-medium text-text hover:bg-accent/10"
                >
                    {t("Cancel")}
                </button>
                <button
                    type="button"
                    autoFocus
                    onClick={runConfirm}
                    className="rounded-card bg-danger px-4 py-2 text-sm font-semibold text-on-accent
                    transition-transform duration-150 hover:scale-105"
                >
                    {t("Delete")}
                </button>
            </div>
        </Modal>
    );

    const headerButton = "rounded-control p-2 text-text transition-colors duration-150 hover:bg-accent/10";

    return (
        <>
            <div className="flex min-h-0 flex-1">
                {/* Thread column */}
                <div className="relative flex min-w-0 flex-1 flex-col">
                    {/* Header */}
                    <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent/10">
                            <Sparkles size={16} className="text-accent" />
                        </span>
                        {/* Fixed name on top, the thread's subject in
                            mono below — the title used to change on its
                            own when the agent renamed the chat and you
                            lost track of where you were. */}
                        <div className="min-w-0 flex-1">
                            <h2 className="truncate text-[15px] font-semibold leading-tight">{t("AiAssistant")}</h2>
                            {activeChat && (
                                <p className="truncate font-mono text-[11px] text-text-3">
                                    {activeChat.title}
                                </p>
                            )}
                        </div>

                        {headerActions}
                        <button
                            type="button"
                            aria-label={t("ChatHistory")}
                            title={t("ChatHistory")}
                            onClick={() => setHistoryOpen((v) => !v)}
                            className={headerButton}
                        >
                            <History size={18} />
                        </button>
                        <button
                            type="button"
                            aria-label={t("NewChat")}
                            title={t("NewChat")}
                            onClick={startNewChat}
                            className={headerButton}
                        >
                            <Plus size={18} />
                        </button>
                        {onToggleFullScreen && (
                            <button
                                type="button"
                                aria-label={t(fullScreen ? "AssistantExitFullScreen" : "AssistantFullScreen")}
                                title={t(fullScreen ? "AssistantExitFullScreen" : "AssistantFullScreen")}
                                aria-pressed={fullScreen}
                                onClick={onToggleFullScreen}
                                data-testid="assistant-fullscreen-toggle"
                                className={headerButton}
                            >
                                {fullScreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
                            </button>
                        )}
                        {onClose && (
                            <button
                                type="button"
                                aria-label={t("CloseAssistant")}
                                title={t("CloseAssistant")}
                                onClick={onClose}
                                className={headerButton}
                            >
                                <X size={18} />
                            </button>
                        )}
                    </div>

                    {/* History drawer — popover & mobile */}
                    <AnimatePresence>
                        {historyOpen && (
                            <motion.aside
                                initial={{ x: reducedMotion ? 0 : -320, opacity: reducedMotion ? 0 : 1 }}
                                animate={{ x: 0, opacity: 1 }}
                                exit={{ x: reducedMotion ? 0 : -320, opacity: reducedMotion ? 0 : 1 }}
                                transition={{ duration: 0.2, ease: "easeOut" }}
                                className={`absolute bottom-0 left-0 top-[53px] z-10 flex w-72 max-w-[85%]
                                flex-col border-r border-border bg-surface shadow-xl
                                `}
                            >
                                <div className="flex items-center justify-between p-3 pb-1">
                                    <h3 className="font-semibold">{t("AgentChats")}</h3>
                                    <button
                                        type="button"
                                        aria-label={t("CloseHistory")}
                                        onClick={() => setHistoryOpen(false)}
                                        className={headerButton}
                                    >
                                        <X size={16} />
                                    </button>
                                </div>
                                {chatList}
                            </motion.aside>
                        )}
                    </AnimatePresence>

                    {/* What waits above the conversation: the approval tray, the
                        unread note, the call to connect. Capped and scrolling on its own, so a
                        long queue cannot push the thread and the composer off the screen. */}
                    {above && (
                        <div
                            className="mx-auto flex max-h-[45%] w-full max-w-3xl shrink-0 flex-col gap-2.5 overflow-y-auto overscroll-contain px-3 pt-3"
                            data-testid="assistant-above"
                        >
                            {above}
                        </div>
                    )}

                    {/* Messages / empty state */}
                    {/* `overscroll-contain`: on reaching the end of the
                        conversation the scroll STOPS instead of carrying
                        on into the page behind the panel. */}
                    <div
                        className="flex-1 overflow-y-auto overscroll-contain"
                        onClick={() => setHistoryOpen(false)}
                    >
                        {messages.length === 0 && !isSending ? (
                            // `min-h-full`, not `h-full`: with the tray above it the room can be
                            // shorter than this content, and a centred column that overflows a
                            // fixed height loses its top where no scroll can reach it.
                            <div className="flex min-h-full flex-col items-center justify-center gap-3 px-5 py-4 text-center">
                                <div className="flex h-14 w-14 items-center justify-center rounded-full
                                bg-accent/10 ring-8 ring-accent/5">
                                    <Sparkles size={24} className="text-accent" />
                                </div>
                                <div>
                                    <h3 className="text-xl font-semibold">{t(empty.title)}</h3>
                                    <p className="mt-1 max-w-md text-sm text-text-2">{t(empty.subtitle)}</p>
                                </div>
                                <div className="mt-1 flex flex-wrap justify-center gap-2">
                                    {/* Only at the start: after the first
                                        exchange you already know what to
                                        ask, and the shortcut turns into
                                        noise above the input. */}
                                    {empty.suggestions.map((key) => (
                                        <button
                                            key={key}
                                            type="button"
                                            onClick={() => send(t(key))}
                                            className="rounded-full border border-border px-3.5 py-1.5
                                            text-sm text-text transition-colors duration-200
                                            hover:bg-accent hover:text-on-accent"
                                        >
                                            {t(key)}
                                        </button>
                                    ))}
                                </div>
                                <AgentPrivacyNotice />
                            </div>
                        ) : (
                            <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-3 py-4">
                                {messages.map((message, index) => (
                                    <motion.div
                                        key={`${index}-${message.role}`}
                                        initial={{ opacity: 0, y: reducedMotion ? 0 : 8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ duration: 0.2 }}
                                        className={`max-w-[88%] rounded-card px-3.5 py-2.5 text-[15px]
                                        leading-relaxed ${
                                            message.role === "USER"
                                                ? "self-end whitespace-pre-wrap rounded-br-md bg-accent text-on-accent shadow-sm"
                                                : "self-start rounded-bl-md border border-border bg-accent/5"
                                        }`}
                                    >
                                        {message.role === "USER"
                                            ? message.segments[0]?.text
                                            : <AgentSegments segments={message.segments} onInternalLink={goToPage} />}
                                    </motion.div>
                                ))}
                                {isSending && (
                                    <div className={`self-start rounded-card rounded-bl-md border
                                    border-border bg-accent/5 ${
                                        streamSegments.length > 0 ? "max-w-[88%] px-3.5 py-2.5 text-[15px] leading-relaxed" : "max-w-[75%]"
                                    }`}
                                        aria-label={t("AgentThinking")}
                                    >
                                        {streamSegments.length > 0
                                            ? (
                                                <>
                                                    <AgentSegments segments={streamSegments} onInternalLink={goToPage} />
                                                    {/* Blinking caret: the reply is still streaming. */}
                                                    <span
                                                        aria-hidden="true"
                                                        className="mt-1.5 inline-block h-4 w-2
                                                        animate-pulse rounded-sm bg-accent"
                                                    />
                                                </>
                                            )
                                            : <TypingDots />}
                                    </div>
                                )}
                                <div ref={bottomRef} />
                            </div>
                        )}
                    </div>

                    {/* Composer */}
                    <div className="border-t border-border p-2.5">
                        <div className="mx-auto flex w-full max-w-3xl items-end gap-2">
                            <textarea
                                ref={inputRef}
                                rows={1}
                                value={input}
                                onChange={(e) => {
                                    setInput(e.target.value);
                                    e.target.style.height = "auto";
                                    e.target.style.height = `${Math.min(e.target.scrollHeight, 128)}px`;
                                    // Scrollbar only once the cap is hit — otherwise the
                                    // 1-row placeholder shows a phantom scroll.
                                    e.target.style.overflowY =
                                        e.target.scrollHeight > 128 ? "auto" : "hidden";
                                }}
                                onKeyDown={onInputKeyDown}
                                placeholder={t("AgentInputPlaceholder")}
                                maxLength={4000}
                                className="max-h-32 flex-1 resize-none overflow-y-hidden rounded-card
                                border border-border bg-surface px-4 py-2.5 text-[15px]
                                text-text outline-none placeholder:text-text-3
                                focus:border-border focus:ring-2 focus:ring-accent/20"
                            />
                            <button
                                type="button"
                                aria-label={t("AgentSend")}
                                onClick={() => send()}
                                disabled={!input.trim() || isSending}
                                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full
                                bg-accent text-on-accent transition-all duration-200 hover:scale-105
                                disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
                            >
                                <Send size={18} />
                            </button>
                        </div>
                    </div>
                </div>
            </div>
            {confirmDialog}
        </>
    );
}
