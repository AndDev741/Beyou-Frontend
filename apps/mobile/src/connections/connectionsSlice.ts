import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { ApiErrorPayload } from '@beyou/api/apiError';
import type { AgentHome, Approval, Approvals, Connections } from '@beyou/types/connections/connections';

/**
 * What the assistant has outside the conversation: the approval queue, the "home" summary (how
 * many are waiting, the state of its own pass) and the connected apps.
 *
 * One place for all of it because several screens read it at once and have to agree: the tray
 * on the dashboard, the cards inside a chat, the Connected apps block (in the assistant sheet
 * and on the Second Brain screen) and the dot on the bottom bar's assistant button. With a copy
 * in each, approving a card in the chat would leave the tray and the dot showing it.
 *
 * A slice here, where the web keeps a module store. The web's reason does not apply: its slices
 * are written to localStorage and a queued email carries its whole text, while the phone's
 * store is memory only. And the phone gains something the web gets from reloading the page:
 * `store.ts` resets every slice when the person signs out, so the next account on this device
 * starts with an empty queue.
 */
export type ConnectionsState = {
  /** Null until the queue has been read once. */
  approvals: Approvals | null;
  home: AgentHome | null;
  /** The queue was asked for at least once in this session. */
  inboxAsked: boolean;
  /** The queue could not be read and there is nothing to show in its place. */
  inboxFailed: boolean;
  /** Approval ids a chat card already asked for once, so a card that is gone asks only once. */
  lookedFor: string[];
  /** Null until the connected apps have been read once. */
  connections: Connections | null;
  connectionsAsked: boolean;
  connectionsError: ApiErrorPayload | null;
  /** Google was connected a moment ago: the assistant says so once when it opens. */
  connectedNotice: boolean;
};

const initialState: ConnectionsState = {
  approvals: null,
  home: null,
  inboxAsked: false,
  inboxFailed: false,
  lookedFor: [],
  connections: null,
  connectionsAsked: false,
  connectionsError: null,
  connectedNotice: false,
};

/** How many decided approvals stay on show, as on the server. */
const RECENT_LIMIT = 20;

const connectionsSlice = createSlice({
  name: 'connections',
  initialState,
  reducers: {
    inboxAsked(state) {
      state.inboxAsked = true;
    },
    /** One read of the queue and the summary. A half that failed keeps what was there. */
    inboxLoaded(state, action: PayloadAction<{ approvals?: Approvals; home?: AgentHome }>) {
      const { approvals, home } = action.payload;
      if (approvals) state.approvals = approvals;
      if (home) state.home = home;
      // Only a failure with nothing to show is worth a message.
      state.inboxFailed = !approvals && state.approvals === null;
    },
    homeLoaded(state, action: PayloadAction<AgentHome>) {
      state.home = action.payload;
    },
    approvalLookedFor(state, action: PayloadAction<string>) {
      if (!state.lookedFor.includes(action.payload)) state.lookedFor.push(action.payload);
    },
    /**
     * The server's answer to Approve or Reject, for everyone watching.
     *
     * An answer that is still `PENDING` ran nothing: something has to be fixed first (Google
     * not connected, a permission missing). It stays in the queue with that reason on it and
     * can be approved again. Any other status is final and moves it to "decided".
     */
    approvalAnswered(state, action: PayloadAction<Approval>) {
      const answered = action.payload;
      const current = state.approvals ?? { pending: [], recent: [] };
      if (answered.status === 'PENDING') {
        const known = current.pending.some((approval) => approval.id === answered.id);
        const pending = known
          ? current.pending.map((approval) => (approval.id === answered.id ? answered : approval))
          : [...current.pending, answered];
        state.approvals = { pending, recent: current.recent };
      } else {
        const pending = current.pending.filter((approval) => approval.id !== answered.id);
        const recent = [answered, ...current.recent.filter((approval) => approval.id !== answered.id)].slice(
          0,
          RECENT_LIMIT,
        );
        state.approvals = { pending, recent };
      }
      if (state.home) state.home.pendingApprovals = state.approvals.pending.length;
    },
    connectionsAsked(state) {
      state.connectionsAsked = true;
    },
    /** Every connection call answers with the whole state; this is where it lands. */
    connectionsLoaded(state, action: PayloadAction<Connections>) {
      state.connections = action.payload;
      state.connectionsAsked = true;
      state.connectionsError = null;
    },
    connectionsFailed(state, action: PayloadAction<ApiErrorPayload>) {
      state.connectionsError = action.payload;
    },
    connectedNoticeSet(state, action: PayloadAction<boolean>) {
      state.connectedNotice = action.payload;
    },
  },
});

export const {
  inboxAsked,
  inboxLoaded,
  homeLoaded,
  approvalLookedFor,
  approvalAnswered,
  connectionsAsked,
  connectionsLoaded,
  connectionsFailed,
  connectedNoticeSet,
} = connectionsSlice.actions;

export default connectionsSlice.reducer;
