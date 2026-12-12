import { useEffect, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
    approveApproval,
    getAgentHome,
    getApprovals,
    getConnections,
    rejectApproval,
    startBefreeConnection,
    startNotionConnection,
    startGoogleConnection,
} from "@beyou/api/connections/connectionsApi";
import type { ApiErrorPayload } from "@beyou/api/apiError";
import type {
    AgentHome,
    Approval,
    Approvals,
    ConnectionLevel,
    Connections,
} from "@beyou/types/connections/connections";
import { leaveTo } from "../../utils/leaveTo";

/**
 * What the assistant has outside the conversation: the approval queue, the "home" summary
 * (how many are waiting, the state of its own pass) and the connected apps.
 *
 * One store for all of it because four places read it at once and have to agree: the tray in
 * the assistant's panel, the approval cards inside a chat, the Connected apps block (also on the
 * Second Brain page) and the count on the assistant's bubble and on the bottom bar's button.
 * With a copy in each, approving a card in the chat would leave the tray and the badge showing
 * it for the rest of the visit.
 *
 * A module store and not a Redux slice, on purpose. A queued email carries its whole text, and
 * every slice is written to localStorage unless someone remembers to blacklist it. This one
 * lives in memory only. Logging out reloads the page (`window.location.href = "/"`), which is
 * what empties it for the next account.
 */
export type ConnectionsState = {
    /** Null until the queue has been read once. */
    approvals: Approvals | null;
    home: AgentHome | null;
    /** The queue could not be read. The tray says so; the badge stays quiet. */
    inboxFailed: boolean;
    /** Null until the connected apps have been read once. */
    connections: Connections | null;
    connectionsError: ApiErrorPayload | null;
};

const EMPTY: ConnectionsState = {
    approvals: null,
    home: null,
    inboxFailed: false,
    connections: null,
    connectionsError: null,
};

/** How many decided approvals the queue keeps on show, as the server does. */
const RECENT_LIMIT = 20;

let state: ConnectionsState = EMPTY;
const listeners = new Set<() => void>();

let inboxAsked = false;
let inboxInFlight: Promise<void> | null = null;
/** Counts the reads of the queue, so a read only frees the slot while it is still its own. */
let inboxRead = 0;
let connectionsAsked = false;
let connectionsInFlight: Promise<void> | null = null;
/** Approval ids already looked for once, so a card that is not in the queue asks only once. */
const lookedFor = new Set<string>();

const set = (patch: Partial<ConnectionsState>) => {
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
};

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

export const getConnectionsState = () => state;

/** Tests start from an empty store; nothing in the app calls this. */
export function resetConnectionsStore(): void {
    state = EMPTY;
    inboxAsked = false;
    inboxInFlight = null;
    connectionsAsked = false;
    connectionsInFlight = null;
    lookedFor.clear();
    for (const listener of [...listeners]) listener();
}

/**
 * Reads the queue and the home summary again. Both, always: the count on the nav comes from
 * the same answer as the cards, so they cannot disagree. Calls made while one is in flight
 * share it.
 */
export function refreshInbox(t: TFunction): Promise<void> {
    inboxAsked = true;
    if (inboxInFlight) return inboxInFlight;
    const mine = ++inboxRead;
    const release = () => {
        if (inboxRead === mine) inboxInFlight = null;
    };
    inboxInFlight = (async () => {
        try {
            const [approvals, home] = await Promise.all([getApprovals(t), getAgentHome(t)]);
            // Released before the answer is published, and the order matters. A chat card
            // whose approval is not in this answer asks for a fresh read the moment it hears
            // of it, from inside `set`. With the slot still taken it would be handed this same
            // read back, already answered, and give up on an approval queued a second ago.
            release();
            set({
                approvals: approvals.success ?? state.approvals,
                home: home.success ?? state.home,
                // Only a failure with nothing to show is worth a message.
                inboxFailed: !approvals.success && state.approvals === null,
            });
        } finally {
            release();
        }
    })();
    return inboxInFlight;
}

/** Reads the queue once per page load, however many components ask. */
export function ensureInbox(t: TFunction): void {
    if (!inboxAsked) void refreshInbox(t);
}

/**
 * A chat card whose approval is not in the queue yet. A tool can finish and hand over its id
 * while the turn is still running, before anything told the queue to read itself again.
 */
export function lookForApproval(id: string, t: TFunction): Promise<void> {
    if (lookedFor.has(id)) return inboxInFlight ?? Promise.resolve();
    lookedFor.add(id);
    return refreshInbox(t);
}

export function refreshConnections(t: TFunction): Promise<void> {
    connectionsAsked = true;
    if (connectionsInFlight) return connectionsInFlight;
    connectionsInFlight = (async () => {
        const response = await getConnections(t);
        if (response.success) set({ connections: response.success, connectionsError: null });
        else set({ connectionsError: response.error ?? {} });
    })().finally(() => {
        connectionsInFlight = null;
    });
    return connectionsInFlight;
}

export function ensureConnections(t: TFunction): void {
    if (!connectionsAsked) void refreshConnections(t);
}

/** Every connection call answers with the whole state; this is where it lands. */
export function setConnections(connections: Connections): void {
    connectionsAsked = true;
    set({ connections, connectionsError: null });
}

export function setHome(home: AgentHome): void {
    set({ home });
}

/** The errors that mean the queue on screen is older than the one on the server. */
const STALE_QUEUE = new Set(["APPROVAL_NOT_FOUND", "APPROVAL_CLOSED", "APPROVAL_EXPIRED"]);

/**
 * Approves or rejects, and moves the approval from "waiting" to "decided" for everyone
 * watching. The answer is returned as it came, so the card can say what went wrong.
 *
 * One answer does not move it: approving can come back still `PENDING` with an `errorKey`,
 * when nothing ran because something has to be fixed first (Google not connected, a permission
 * missing). It stays in the queue with that reason on it, and can be approved again.
 */
export async function decideApproval(
    id: string,
    decision: "approve" | "reject",
    t: TFunction,
): Promise<{ success?: Approval; error?: ApiErrorPayload }> {
    const response = decision === "approve" ? await approveApproval(id, t) : await rejectApproval(id, t);
    const decided = response.success;
    if (decided && decided.status === "PENDING") {
        const current = state.approvals ?? { pending: [], recent: [] };
        const known = current.pending.some((approval) => approval.id === id);
        const pending = known
            ? current.pending.map((approval) => (approval.id === id ? decided : approval))
            : [...current.pending, decided];
        set({
            approvals: { pending, recent: current.recent },
            home: state.home ? { ...state.home, pendingApprovals: pending.length } : state.home,
        });
    } else if (decided) {
        const current = state.approvals ?? { pending: [], recent: [] };
        const pending = current.pending.filter((approval) => approval.id !== id);
        const recent = [decided, ...current.recent.filter((approval) => approval.id !== id)].slice(0, RECENT_LIMIT);
        set({
            approvals: { pending, recent },
            home: state.home ? { ...state.home, pendingApprovals: pending.length } : state.home,
        });
    } else if (response.error?.errorKey && STALE_QUEUE.has(response.error.errorKey)) {
        void refreshInbox(t);
    }
    return response;
}

/** The approval a chat card points at, wherever it sits in the queue. */
export function findApproval(approvals: Approvals | null, id: string): Approval | null {
    if (!approvals) return null;
    return (
        approvals.pending.find((approval) => approval.id === id) ??
        approvals.recent.find((approval) => approval.id === id) ??
        null
    );
}

/** The number on the Assistant nav item. The list when it is read, the summary until then. */
export function pendingCount(current: ConnectionsState): number {
    return current.approvals ? current.approvals.pending.length : (current.home?.pendingApprovals ?? 0);
}

/** A note from the assistant's own pass that nobody has opened yet. */
export function hasUnreadNote(current: ConnectionsState): boolean {
    return current.home?.proactive.unread === true;
}

/**
 * Sends the browser to Google to give (or widen) the permission. Resolves with an error when
 * the trip could not start. On success the tab navigates away and nothing after it runs.
 */
export async function startGoogleTrip(
    levels: { calendar: ConnectionLevel; gmail: ConnectionLevel },
    t: TFunction,
): Promise<ApiErrorPayload | null> {
    const response = await startGoogleConnection({ ...levels, client: "WEB" }, t);
    if (!response.success) return response.error ?? {};
    leaveTo(response.success.authUrl);
    return null;
}

/**
 * Sends the browser to beFree's consent screen, where the person signs in and allows reading,
 * or reading and changing. The same contract as the trip to Google.
 */
export async function startBefreeTrip(level: "READ" | "ACT", t: TFunction): Promise<ApiErrorPayload | null> {
    const response = await startBefreeConnection(level, t);
    if (!response.success) return response.error ?? {};
    leaveTo(response.success.authUrl);
    return null;
}

/**
 * Sends the browser to Notion's consent screen, where the person signs in and picks a
 * workspace. The same contract as the trips to Google and beFree.
 */
export async function startNotionTrip(level: "READ" | "ACT", t: TFunction): Promise<ApiErrorPayload | null> {
    const response = await startNotionConnection(level, t);
    if (!response.success) return response.error ?? {};
    leaveTo(response.success.authUrl);
    return null;
}

/** The store, for a component that only shows what is there. */
export function useConnectionsState(): ConnectionsState {
    return useSyncExternalStore(subscribe, getConnectionsState, getConnectionsState);
}

/** The store, read once if nobody has yet: the queue and the home summary. */
export function useInbox(): ConnectionsState {
    const { t } = useTranslation();
    const current = useConnectionsState();
    useEffect(() => ensureInbox(t), [t]);
    return current;
}
