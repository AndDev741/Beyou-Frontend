import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useReducedMotion } from "framer-motion";
import { toast } from "react-toastify";
import { useSelector } from "react-redux";
import { agentChat, agentMessage, agentSegment } from "@beyou/types/agent/chatType";
import {
    createAgentChat,
    deleteAgentChat,
    deleteAllAgentChats,
    getAgentChats,
    getAgentMessages,
    renameAgentChat,
} from "@beyou/api/agent/agentChats";
import { streamAgentMessage } from "@beyou/api/agent/agentStream";
import { getFriendlyErrorMessage } from "@beyou/api/apiError";
import type { RootState } from "@beyou/state/rootReducer";
import { selectedFocusGroupId } from "@beyou/state";
import { useAgentRefresh } from "../../hooks/useAgentRefresh";
import { onAgentDraft, takeAgentDraft } from "./agentPanelBus";
import { isAssistantAddress } from "./assistantRoute";

const VISIBLE_ROLES = ["USER", "ASSISTANT"];
const AUTO_TITLE_MAX = 40;

export type AgentChatOptions = {
    /** True while the conversation is on screen: the panel is open, or the page is mounted. */
    visible: boolean;
    /**
     * Runs before a link the assistant suggested navigates. The panel closes itself, because
     * going to see what the agent did with the panel still covering the screen hides exactly
     * what you went to check. The page has nothing to close.
     */
    beforeNavigate?: () => void;
};

/**
 * The conversation with the assistant: the chat list, the open thread, the reply being
 * streamed and everything a person can do to them.
 *
 * It is a hook and not a component so the shell stays apart from the chat. The panel
 * (`AgentPanel`) keeps this state alive while it is closed, so the conversation survives page
 * changes, and it is the same state in both of the panel's sizes. `AgentChatView` draws it and
 * the shell owns no line of chat logic.
 */
export function useAgentChat({ visible, beforeNavigate }: AgentChatOptions) {
    const { t } = useTranslation();
    const reducedMotion = useReducedMotion();
    const location = useLocation();
    const navigate = useNavigate();

    const beforeNavigateRef = useRef(beforeNavigate);
    beforeNavigateRef.current = beforeNavigate;
    /**
     * An internal link the agent suggested.
     *
     * A link to `/assistant` goes nowhere: that address is this panel. Replies written while
     * the chat had a page of its own still carry it ("Waiting for you", "Connected apps"), and
     * following one would close the conversation and open it again over the dashboard.
     */
    const goToPage = useCallback(
        (href: string) => {
            if (isAssistantAddress(href)) return;
            beforeNavigateRef.current?.();
            navigate(href);
        },
        [navigate],
    );

    const refreshDomains = useAgentRefresh();
    // Ref so an in-flight send captures the page the message was SENT from.
    const currentPageRef = useRef(location.pathname);
    currentPageRef.current = location.pathname;

    // The entry open in Focus Mode travels with the message, so "add a step here" has something
    // to resolve to. Only from /focus: the slice keeps its selection after the person leaves, and
    // an entry they stopped looking at is not what "here" means.
    const focusRoutine = useSelector((state: RootState) => state.todayRoutine.routine);
    const focusIndex = useSelector((state: RootState) => state.focus.selectedIndex);
    const focusItemRef = useRef<string | undefined>(undefined);
    focusItemRef.current = location.pathname.startsWith("/focus")
        ? selectedFocusGroupId(focusRoutine, focusIndex)
        : undefined;

    const [historyOpen, setHistoryOpen] = useState(false);
    const [chats, setChats] = useState<agentChat[]>([]);
    const [activeChatId, setActiveChatId] = useState<string | null>(null);
    const [messages, setMessages] = useState<agentMessage[]>([]);
    const [input, setInput] = useState("");
    // Which chat currently has a stream in flight (null = none). Per-chat, so
    // switching away doesn't lock the composer or show a phantom "thinking"
    // bubble in a different chat.
    const [streamingChatId, setStreamingChatId] = useState<string | null>(null);
    // Pending destructive action awaiting confirmation in the shared Modal —
    // one chat, or "all" (reset). Clearer than a two-tap-to-confirm button.
    const [confirm, setConfirm] = useState<{ kind: "chat"; chat: agentChat } | { kind: "all" } | null>(null);
    // Inline chat-title editing.
    const [editingChatId, setEditingChatId] = useState<string | null>(null);
    const [editingTitle, setEditingTitle] = useState("");
    // Streaming reply in flight: segments accumulate in a ref (cheap) and are
    // flushed to state once per animation frame — a setState per token would
    // re-render the markdown tree dozens of times a second.
    const [streamSegments, setStreamSegments] = useState<agentSegment[]>([]);
    const streamSegmentsRef = useRef<agentSegment[]>([]);
    const rafRef = useRef<number | null>(null);
    // Cancels the in-flight fetch on unmount (logout) / chat switch, so the
    // reader stops and we stop paying for the LLM instead of firing setState
    // into an unmounted tree.
    const abortRef = useRef<AbortController | null>(null);

    const bottomRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    // Mirrors activeChatId for in-flight sends: if the user switches chats
    // while the agent is replying, the reply must NOT land in the new thread.
    // Updated explicitly at every transition (state updates are async, so a
    // render-time mirror alone misses the create-chat-then-send path).
    const activeChatIdRef = useRef<string | null>(null);

    const activeChat = chats.find((c) => c.id === activeChatId) ?? null;
    // The composer/indicator reflect only the chat being viewed.
    const isSending = streamingChatId !== null && streamingChatId === activeChatId;

    const resetInputHeight = () => {
        if (inputRef.current) {
            inputRef.current.style.height = "auto";
            inputRef.current.style.overflowY = "hidden";
        }
    };

    const scheduleStreamFlush = useCallback(() => {
        if (rafRef.current != null) return;
        rafRef.current = requestAnimationFrame(() => {
            rafRef.current = null;
            setStreamSegments([...streamSegmentsRef.current]);
        });
    }, []);

    const clearStreaming = useCallback(() => {
        if (rafRef.current != null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
        }
        abortRef.current?.abort();
        abortRef.current = null;
        streamSegmentsRef.current = [];
        setStreamSegments([]);
    }, []);

    // Stop any in-flight stream when the chat unmounts (e.g. logout tears down
    // the ProtectedRoute subtree while a reply is still streaming).
    useEffect(() => () => abortRef.current?.abort(), []);

    // Live segment building, mirroring the backend AgentTurnBuilder: tokens
    // extend the trailing text run; a finished tool replaces its started chip.
    const appendToken = useCallback((token: string) => {
        const segs = streamSegmentsRef.current;
        const last = segs[segs.length - 1];
        if (last && last.type === "text") {
            segs[segs.length - 1] = { ...last, text: (last.text ?? "") + token };
        } else {
            segs.push({ type: "text", text: token });
        }
    }, []);

    const applyToolEvent = useCallback((tool: agentSegment) => {
        const segs = streamSegmentsRef.current;
        if (tool.status === "started") {
            segs.push(tool);
            return;
        }
        for (let i = segs.length - 1; i >= 0; i--) {
            const seg = segs[i];
            if (seg.type === "tool" && seg.tool === tool.tool && seg.status === "started") {
                segs[i] = tool;
                return;
            }
        }
        segs.push(tool);
    }, []);

    const openChat = useCallback(async (chatId: string) => {
        setActiveChatId(chatId);
        activeChatIdRef.current = chatId;
        setHistoryOpen(false);
        setMessages([]);
        // An in-flight stream belongs to the previous chat — stop showing it.
        clearStreaming();
        const response = await getAgentMessages(chatId, t);
        if (response.success) {
            setMessages(response.success.filter((m) => VISIBLE_ROLES.includes(m.role)));
        } else {
            toast.error(getFriendlyErrorMessage(t, response.error));
        }
    }, [t, clearStreaming]);

    /**
     * Reads the chat list again without touching the open thread. The assistant's own pass
     * writes into a conversation this list has never heard of, and its title is what the
     * header shows.
     */
    const reloadChats = useCallback(async () => {
        const response = await getAgentChats(t);
        if (response.success) setChats(response.success);
    }, [t]);

    // Set when a page handed over a draft (see the effect further down). The first load
    // below then leaves the fresh conversation alone instead of resuming the last one over it.
    const draftClaimedRef = useRef(false);

    // First mount (= first FAB click, or the page opening): load the list and resume the
    // most recent conversation — the backend already orders by activity.
    useEffect(() => {
        const loadChats = async () => {
            const response = await getAgentChats(t);
            if (!response.success) {
                toast.error(getFriendlyErrorMessage(t, response.error));
                return;
            }
            setChats(response.success);
            // `activeChatIdRef` is already set when something opened a chat while the list was
            // still coming (the unread note's button above the thread): that one stays.
            if (response.success.length > 0 && !draftClaimedRef.current && activeChatIdRef.current === null) {
                openChat(response.success[0].id);
            }
        };
        loadChats();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (visible) {
            bottomRef.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
        }
    }, [messages, isSending, streamSegments, visible, reducedMotion]);

    const startNewChat = () => {
        // No server round-trip: the chat row is only created with the first message.
        setActiveChatId(null);
        activeChatIdRef.current = null;
        setMessages([]);
        clearStreaming();
        setHistoryOpen(false);
        inputRef.current?.focus();
    };

    // A draft handed over by a page (see agentPanelBus) opens a fresh conversation with the
    // text in the input. A fresh one on purpose: the draft is about something new, and
    // dropping it into whatever chat was last open would mix two subjects. The ref keeps the
    // subscription stable while still calling the current startNewChat.
    const startNewChatRef = useRef(startNewChat);
    startNewChatRef.current = startNewChat;
    useEffect(() => {
        const applyDraft = () => {
            const draft = takeAgentDraft();
            if (!draft) return;
            draftClaimedRef.current = true;
            startNewChatRef.current();
            setInput(draft);
            // The box grows on typing, and a draft is not typed: size it once the text is in,
            // so a three-line draft is not shown through a one-line slot.
            requestAnimationFrame(() => {
                const el = inputRef.current;
                if (!el) return;
                el.style.height = "auto";
                el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
                el.style.overflowY = el.scrollHeight > 128 ? "auto" : "hidden";
                el.focus();
            });
        };
        applyDraft();
        return onAgentDraft(applyDraft);
    }, []);

    const removeChat = async (chatId: string) => {
        const response = await deleteAgentChat(chatId, t);
        if (response.error) {
            toast.error(getFriendlyErrorMessage(t, response.error));
            return;
        }
        setChats((prev) => prev.filter((c) => c.id !== chatId));
        if (activeChatId === chatId) {
            setActiveChatId(null);
            activeChatIdRef.current = null;
            setMessages([]);
            clearStreaming();
        }
    };

    const bumpChat = (chatId: string) => {
        setChats((prev) => {
            const current = prev.find((c) => c.id === chatId);
            if (!current) return prev;
            const bumped = { ...current, updatedAt: new Date().toISOString() };
            return [bumped, ...prev.filter((c) => c.id !== chatId)];
        });
    };

    const startRename = (chat: agentChat) => {
        setEditingChatId(chat.id);
        setEditingTitle(chat.title);
    };

    const saveRename = async (chatId: string) => {
        const title = editingTitle.trim();
        setEditingChatId(null);
        const current = chats.find((c) => c.id === chatId);
        if (!title || title === current?.title) return; // nothing to do
        const response = await renameAgentChat(chatId, title, t);
        if (response.error) {
            toast.error(getFriendlyErrorMessage(t, response.error));
            return;
        }
        setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, title } : c)));
    };

    const clearAllChats = async () => {
        const response = await deleteAllAgentChats(t);
        if (response.error) {
            toast.error(getFriendlyErrorMessage(t, response.error));
            return;
        }
        setChats([]);
        setActiveChatId(null);
        activeChatIdRef.current = null;
        setMessages([]);
        clearStreaming();
        toast.success(t("ClearAllChatsDone"));
    };

    const runConfirm = () => {
        if (!confirm) return;
        if (confirm.kind === "chat") removeChat(confirm.chat.id);
        else clearAllChats();
        setConfirm(null);
    };

    const send = async (rawText?: string) => {
        const text = (rawText ?? input).trim();
        if (!text || isSending) return;

        setInput("");
        resetInputHeight();
        setMessages((prev) => [...prev, { role: "USER", segments: [{ type: "text", text }] }]);

        // Fresh cancel handle for this stream (abort any prior in-flight one).
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;

        let chatId = activeChatId;
        try {
            if (!chatId) {
                // First message names the chat so the history never fills with "New chat".
                const created = await createAgentChat(t, text.slice(0, AUTO_TITLE_MAX));
                if (!created.success) {
                    toast.error(getFriendlyErrorMessage(t, created.error));
                    setMessages((prev) => prev.slice(0, -1));
                    return;
                }
                chatId = created.success.id;
                setActiveChatId(chatId);
                activeChatIdRef.current = chatId;
                setChats((prev) => [created.success as agentChat, ...prev]);
            }
            setStreamingChatId(chatId);

            // The user may switch chats while the agent streams — the exchange
            // is persisted server-side and will show up when the original chat
            // is reopened, so events for another thread are dropped, not shown.
            const onThisChat = () => activeChatIdRef.current === chatId;

            await streamAgentMessage(chatId, text, {
                onToken: (token) => {
                    if (!onThisChat()) return;
                    appendToken(token);
                    scheduleStreamFlush();
                },
                onTool: (event) => {
                    if (!onThisChat()) return;
                    applyToolEvent({
                        type: "tool",
                        tool: event.tool,
                        status: event.status,
                        error: event.error,
                        domains: event.domains,
                        // A tool that queued something: the card is drawn while the turn is
                        // still running, not only once it ends.
                        approvalId: event.approvalId,
                    });
                    scheduleStreamFlush();
                },
                onDone: (segments) => {
                    if (onThisChat()) {
                        // Live segments are best-effort display; done is the source of truth.
                        setMessages((prev) => [...prev, { role: "ASSISTANT", segments }]);
                        clearStreaming();
                    }
                    bumpChat(chatId as string);
                    // Refetch exactly the slices the agent's write tools touched,
                    // once, from the union of domains across the whole turn.
                    const domains = segments.flatMap((s) => (s.type === "tool" ? s.domains ?? [] : []));
                    if (domains.length) refreshDomains(domains, currentPageRef.current);
                },
                onError: (errorKey) => {
                    if (!onThisChat()) return;
                    toast.error(t(errorKey, { defaultValue: t("UnexpectedError") }));
                    clearStreaming();
                    setMessages((prev) => prev.slice(0, -1));
                    setInput(text);
                },
            },
                { currentPage: currentPageRef.current, selectedItemGroupId: focusItemRef.current },
                controller.signal);
        } finally {
            // Clear only if a newer send hasn't taken over the streaming slot.
            setStreamingChatId((cur) => (cur === chatId ? null : cur));
        }
    };

    const onInputKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            send();
        }
    };

    return {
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
        reloadChats,
        startNewChat,
        send,
        onInputKeyDown,
        goToPage,
    };
}

export type AgentChatController = ReturnType<typeof useAgentChat>;
