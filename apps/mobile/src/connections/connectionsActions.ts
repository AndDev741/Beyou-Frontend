import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  approveApproval,
  completeGoogleConnection,
  disconnectGoogle,
  getAgentHome,
  getApprovals,
  getConnections,
  markAgentHomeSeen,
  rejectApproval,
  runAgentPass,
  setAgentProactive,
  setGoogleSourceLevel,
} from '@beyou/api/connections/connectionsApi';
import type { ApiErrorPayload } from '@beyou/api/apiError';
import type {
  AgentHome,
  AgentPassResult,
  Approval,
  Approvals,
  ConnectionLevel,
  Connections,
  GoogleSource,
} from '@beyou/types/connections/connections';
import type { AppDispatch, RootState } from '../store';
import {
  approvalAnswered,
  approvalLookedFor,
  connectionsAsked,
  connectionsFailed,
  connectionsLoaded,
  homeLoaded,
  inboxAsked,
  inboxLoaded,
  type ConnectionsState,
} from './connectionsSlice';

type Thunk<Result> = (dispatch: AppDispatch, getState: () => RootState) => Result;

type Answer<T> = { success?: T; error?: ApiErrorPayload };

/**
 * One read in flight per store, shared by everyone who asks while it runs. Keyed by the
 * store's dispatch, which is one function for the life of a store, so a test's fresh store
 * never waits on another test's read.
 */
const inboxInFlight = new WeakMap<AppDispatch, Promise<void>>();
const connectionsInFlight = new WeakMap<AppDispatch, Promise<void>>();

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/**
 * The answers are checked before they reach a render. The queue is drawn on the app's home
 * screen, and a body of the wrong shape (a proxy's error page, an older server) has to count
 * as "could not read" and never as a list to map over.
 */
const asApprovals = (value: unknown): Approvals | undefined =>
  isRecord(value) && Array.isArray(value.pending) && Array.isArray(value.recent)
    ? (value as unknown as Approvals)
    : undefined;

const asHome = (value: unknown): AgentHome | undefined =>
  isRecord(value) && isRecord(value.proactive) ? (value as unknown as AgentHome) : undefined;

const asConnections = (value: unknown): Connections | undefined =>
  isRecord(value) && isRecord(value.google) && Array.isArray((value.google as Record<string, unknown>).sources)
    ? (value as unknown as Connections)
    : undefined;

/**
 * Reads the queue and the home summary again. Both, always: the dot on the bar comes from the
 * same answer as the cards, so they cannot disagree.
 *
 * An answer that arrives for somebody else is dropped. The person can sign out while a read is
 * out, and the next account must not be handed the previous one's queued emails. The profile
 * object is replaced on every sign-in, so its identity says whose answer this is.
 */
export const refreshInbox =
  (t: TFunction): Thunk<Promise<void>> =>
  (dispatch, getState) => {
    const running = inboxInFlight.get(dispatch);
    if (running) return running;
    dispatch(inboxAsked());
    const who = getState().auth.profile;
    const run = (async () => {
      const [approvals, home] = await Promise.all([getApprovals(t), getAgentHome(t)]);
      if (getState().auth.profile !== who) return;
      dispatch(inboxLoaded({ approvals: asApprovals(approvals.success), home: asHome(home.success) }));
    })().finally(() => {
      inboxInFlight.delete(dispatch);
    });
    inboxInFlight.set(dispatch, run);
    return run;
  };

/** Reads the queue once per session, however many components ask. */
export const ensureInbox =
  (t: TFunction): Thunk<void> =>
  (dispatch, getState) => {
    if (!getState().connections.inboxAsked) void dispatch(refreshInbox(t));
  };

/**
 * A chat card whose approval is not in the queue yet. A tool can finish and hand over its id
 * while the turn is still running, before anything told the queue to read itself again.
 */
export const lookForApproval =
  (id: string, t: TFunction): Thunk<Promise<void>> =>
  (dispatch, getState) => {
    if (getState().connections.lookedFor.includes(id)) return inboxInFlight.get(dispatch) ?? Promise.resolve();
    dispatch(approvalLookedFor(id));
    return dispatch(refreshInbox(t));
  };

export const refreshConnections =
  (t: TFunction): Thunk<Promise<void>> =>
  (dispatch, getState) => {
    const running = connectionsInFlight.get(dispatch);
    if (running) return running;
    dispatch(connectionsAsked());
    const who = getState().auth.profile;
    const run = (async () => {
      const response = await getConnections(t);
      if (getState().auth.profile !== who) return;
      const connections = asConnections(response.success);
      if (connections) dispatch(connectionsLoaded(connections));
      else dispatch(connectionsFailed(response.error ?? {}));
    })().finally(() => {
      connectionsInFlight.delete(dispatch);
    });
    connectionsInFlight.set(dispatch, run);
    return run;
  };

export const ensureConnections =
  (t: TFunction): Thunk<void> =>
  (dispatch, getState) => {
    if (!getState().connections.connectionsAsked) void dispatch(refreshConnections(t));
  };

/** The errors that mean the queue on screen is older than the one on the server. */
const STALE_QUEUE = new Set(['APPROVAL_NOT_FOUND', 'APPROVAL_CLOSED', 'APPROVAL_EXPIRED']);

/**
 * Approves or rejects, and moves the approval for everyone watching. The answer is returned as
 * it came, so the card can say what went wrong.
 */
export const decideApproval =
  (
    id: string,
    decision: 'approve' | 'reject',
    t: TFunction,
  ): Thunk<Promise<Answer<Approval>>> =>
  async (dispatch, getState) => {
    const who = getState().auth.profile;
    const response = decision === 'approve' ? await approveApproval(id, t) : await rejectApproval(id, t);
    if (getState().auth.profile !== who) return response;
    const answered = response.success;
    if (isRecord(answered) && typeof answered.status === 'string') {
      dispatch(approvalAnswered(answered));
      // A read that left before the decision would put the card back to "waiting" when it
      // lands. Read once more after it, so the last word is the server's.
      const stale = inboxInFlight.get(dispatch);
      if (stale) void stale.then(() => dispatch(refreshInbox(t)));
    } else if (response.error?.errorKey && STALE_QUEUE.has(response.error.errorKey)) {
      void dispatch(refreshInbox(t));
    }
    return response;
  };

/** The person opened the assistant's note: the dot and the banner go away. */
export const markNoteSeen =
  (t: TFunction): Thunk<Promise<void>> =>
  async (dispatch, getState) => {
    const who = getState().auth.profile;
    const response = await markAgentHomeSeen(t);
    if (getState().auth.profile !== who) return;
    const home = asHome(response.success);
    if (home) dispatch(homeLoaded(home));
  };

/**
 * A write that answers with the whole connection state. The answer lands in the slice here, so
 * the block in the assistant sheet and the one on the Second Brain screen move together, and
 * the caller only has to word the outcome. A body of the wrong shape is reported as a failure.
 */
const landConnections =
  (call: () => Promise<Answer<Connections>>, t: TFunction): Thunk<Promise<Answer<Connections>>> =>
  async (dispatch, getState) => {
    const who = getState().auth.profile;
    const response = await call();
    if (!response.success) return response;
    const connections = asConnections(response.success);
    if (!connections) return { error: { message: t('UnexpectedError') } };
    if (getState().auth.profile === who) dispatch(connectionsLoaded(connections));
    return { success: connections };
  };

/** Sets what the assistant may do with one source. A 409 comes back as it is, for the caller. */
export const changeSourceLevel = (source: GoogleSource, level: ConnectionLevel, t: TFunction) =>
  landConnections(() => setGoogleSourceLevel(source, level, t), t);

export const disconnect = (t: TFunction) => landConnections(() => disconnectGoogle(t), t);

/** Hands Google's answer to the server, at the end of the consent trip. */
export const finishConnection = (code: string, state: string, t: TFunction) =>
  landConnections(() => completeGoogleConnection(code, state, t), t);

export const changeProactive =
  (enabled: boolean, t: TFunction): Thunk<Promise<Answer<AgentHome>>> =>
  async (dispatch, getState) => {
    const who = getState().auth.profile;
    const response = await setAgentProactive(enabled, t);
    if (!response.success) return response;
    const home = asHome(response.success);
    if (!home) return { error: { message: t('UnexpectedError') } };
    if (getState().auth.profile === who) dispatch(homeLoaded(home));
    return { success: home };
  };

/**
 * One pass right now. It can take over a minute, long enough for the person to have signed
 * out, which is why the answer is checked against the account that asked.
 */
export const runPass =
  (t: TFunction): Thunk<Promise<Answer<AgentPassResult>>> =>
  async (dispatch, getState) => {
    const who = getState().auth.profile;
    const response = await runAgentPass(t);
    if (!response.success) return response;
    const home = asHome(response.success.home);
    if (!home) return { error: { message: t('UnexpectedError') } };
    if (getState().auth.profile === who) {
      dispatch(homeLoaded(home));
      // A note may have come with proposals: the queue has to hear about them.
      if (response.success.outcome === 'POSTED') void dispatch(refreshInbox(t));
    }
    return { success: { outcome: response.success.outcome, home } };
  };

/** The approval a chat card points at, wherever it sits in the queue. */
export function findApproval(approvals: Approvals | null, id: string): Approval | null {
  if (!approvals) return null;
  return (
    approvals.pending.find((approval) => approval.id === id) ??
    approvals.recent.find((approval) => approval.id === id) ??
    null
  );
}

/** How many things wait for the person. The list when it is read, the summary until then. */
export function pendingCount(current: ConnectionsState): number {
  return current.approvals ? current.approvals.pending.length : (current.home?.pendingApprovals ?? 0);
}

/** A note from the assistant's own pass that nobody has opened yet. */
export function hasUnreadNote(current: ConnectionsState): boolean {
  return current.home?.proactive.unread === true;
}

export const selectConnections = (state: RootState): ConnectionsState => state.connections;

/** The queue and the home summary, read once if nobody has yet. */
export function useInbox(): ConnectionsState {
  const dispatch = useDispatch<AppDispatch>();
  const { t } = useTranslation();
  const current = useSelector(selectConnections);
  useEffect(() => {
    dispatch(ensureInbox(t));
  }, [dispatch, t]);
  return current;
}
