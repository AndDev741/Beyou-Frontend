/**
 * The assistant chat has two possible triggers — the bottom bar's centre button
 * and the widget's own floating bubble — but the open state lives in `AgentWidget`
 * (next to the conversation, which must not be lost). The bar asks for the panel
 * through an event instead of lifting that state up to the layout.
 *
 * Mirrors `apps/web/src/components/agent/agentPanelBus.ts`. There is no `window`
 * in React Native, so the bus is a Set of handlers in module scope
 * — mesma API (`openAgentPanel` / `onAgentPanelOpen` devolvendo o unsubscribe).
 */
type OpenHandler = () => void;

const handlers = new Set<OpenHandler>();

/** Asks for the chat to open. A no-op while nobody is subscribed. */
export const openAgentPanel = (): void => {
  // Copy: a handler may unsubscribe during the iteration.
  [...handlers].forEach((handler) => handler());
};

export const onAgentPanelOpen = (handler: OpenHandler): (() => void) => {
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
};

/**
 * A screen can hand the assistant a message to start from: Second Brain does it after an
 * answer, so the assistant can act on what the person just said. The text lands in the input
 * and waits there. Nothing is sent until the person sends it.
 *
 * Same three calls as the web bus. The draft is parked in the module so whoever holds the
 * conversation can also collect one that was handed over before it subscribed.
 */
const draftHandlers = new Set<OpenHandler>();
let pendingDraft: string | null = null;

/** Draft first, then open: the chat must know about the draft before it loads its history. */
export const openAgentPanelWithDraft = (text: string): void => {
  pendingDraft = text;
  [...draftHandlers].forEach((handler) => handler());
  openAgentPanel();
};

/** Hands the parked draft over once. A second call gets nothing. */
export const takeAgentDraft = (): string | null => {
  const draft = pendingDraft;
  pendingDraft = null;
  return draft;
};

export const onAgentDraft = (handler: OpenHandler): (() => void) => {
  draftHandlers.add(handler);
  return () => {
    draftHandlers.delete(handler);
  };
};

/**
 * Where the sheet should open: on a pane other than the conversation, or on one conversation.
 * The dashboard's "Waiting for you" opens the queue, "Read it" opens the assistant's notes,
 * and the screen Google returns to opens the sheet once the connection is made.
 *
 * Parked like the draft, because the asker and the holder do not always exist at the same
 * time: a deep link can open the app cold, and the widget only subscribes once the profile
 * says onboarding is over. Unlike the draft it goes stale. A request nobody collected within
 * a minute was for a moment that has passed, and opening the sheet for it later (at the end
 * of the tutorial, say) would be the app acting on its own.
 */
export type AgentPanelPane = 'waiting' | 'apps';
export type AgentPanelTarget = { pane?: AgentPanelPane; chatId?: string };

const TARGET_TTL_MS = 60_000;
let pendingTarget: { target: AgentPanelTarget; at: number } | null = null;

/** Target first, then open: the holder reads the target as it opens. */
export const openAgentPanelAt = (target: AgentPanelTarget): void => {
  pendingTarget = { target, at: Date.now() };
  openAgentPanel();
};

const freshTarget = (): AgentPanelTarget | null => {
  if (pendingTarget && Date.now() - pendingTarget.at > TARGET_TTL_MS) pendingTarget = null;
  return pendingTarget?.target ?? null;
};

/** Whether a request is waiting for whoever holds the sheet. */
export const hasAgentPanelTarget = (): boolean => freshTarget() !== null;

/** Hands the parked target over once. A second call gets nothing. */
export const takeAgentPanelTarget = (): AgentPanelTarget | null => {
  const target = freshTarget();
  pendingTarget = null;
  return target;
};
