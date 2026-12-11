/**
 * The slice behind everything the assistant has outside the conversation: the approval queue,
 * the home summary and the connected apps.
 *
 * Four screens read it, so the rules live here and are pinned here: one read serves everyone
 * who asks while it is out, a queue that did not load is told apart from an empty one, an
 * answer of the wrong shape never reaches a render, an approval moves (or stays) by what the
 * server said, and nothing of one account is left for the next.
 *
 * Boundary mocked: the connections API.
 */
jest.mock('@beyou/api/connections/connectionsApi');

import {
  approveApproval,
  getAgentHome,
  getApprovals,
  getConnections,
  markAgentHomeSeen,
  rejectApproval,
  runAgentPass,
} from '@beyou/api/connections/connectionsApi';
import i18n from '../src/i18n';
import { logout } from '../src/auth/authSlice';
import { makeStore } from '../src/store';
import {
  decideApproval,
  ensureConnections,
  ensureInbox,
  findApproval,
  hasUnreadNote,
  lookForApproval,
  markNoteSeen,
  pendingCount,
  refreshConnections,
  refreshInbox,
  runPass,
} from '../src/connections/connectionsActions';
import { connected, eventApproval, home, mailApproval, queue } from './fixtures/connections';

const t = i18n.t.bind(i18n);
const approvals = getApprovals as jest.Mock;
const agentHome = getAgentHome as jest.Mock;
const connections = getConnections as jest.Mock;

let store: ReturnType<typeof makeStore>;
const inbox = () => store.getState().connections;

beforeEach(() => {
  jest.clearAllMocks();
  store = makeStore();
  approvals.mockResolvedValue({ success: queue([eventApproval()]) });
  agentHome.mockResolvedValue({ success: home({}, 1) });
  connections.mockResolvedValue({ success: connected() });
});

describe('reading the queue', () => {
  it('reads the queue and the home summary together', async () => {
    await store.dispatch(refreshInbox(t));

    expect(inbox().approvals?.pending).toHaveLength(1);
    expect(inbox().home?.pendingApprovals).toBe(1);
    expect(inbox().inboxFailed).toBe(false);
    expect(pendingCount(inbox())).toBe(1);
  });

  it('shares one read between everyone who asks while it is out', async () => {
    await Promise.all([store.dispatch(refreshInbox(t)), store.dispatch(refreshInbox(t))]);

    expect(approvals).toHaveBeenCalledTimes(1);
    expect(agentHome).toHaveBeenCalledTimes(1);

    await store.dispatch(refreshInbox(t));
    expect(approvals).toHaveBeenCalledTimes(2);
  });

  it('asks once per session through ensureInbox', async () => {
    store.dispatch(ensureInbox(t));
    store.dispatch(ensureInbox(t));
    await store.dispatch(refreshInbox(t));
    store.dispatch(ensureInbox(t));

    expect(approvals).toHaveBeenCalledTimes(1);
  });

  it('says the queue failed only when there is nothing to show in its place', async () => {
    approvals.mockResolvedValueOnce({ error: { message: 'down' } });
    await store.dispatch(refreshInbox(t));
    expect(inbox().inboxFailed).toBe(true);
    expect(inbox().approvals).toBeNull();
    // The summary still landed, and the count falls back to it.
    expect(pendingCount(inbox())).toBe(1);

    await store.dispatch(refreshInbox(t));
    expect(inbox().inboxFailed).toBe(false);

    // A later failure keeps the list that was read.
    approvals.mockResolvedValueOnce({ error: { message: 'down' } });
    await store.dispatch(refreshInbox(t));
    expect(inbox().inboxFailed).toBe(false);
    expect(inbox().approvals?.pending).toHaveLength(1);
  });

  it.each([null, 'oops', [], { pending: 'no' }, {}])('treats a body of the wrong shape (%p) as unread', async (body) => {
    approvals.mockResolvedValueOnce({ success: body });
    agentHome.mockResolvedValueOnce({ success: body });

    await store.dispatch(refreshInbox(t));

    expect(inbox().approvals).toBeNull();
    expect(inbox().home).toBeNull();
    expect(inbox().inboxFailed).toBe(true);
  });

  it('looks for an approval a chat card names once, and only once', async () => {
    await store.dispatch(refreshInbox(t));
    approvals.mockClear();

    await store.dispatch(lookForApproval('gone', t));
    await store.dispatch(lookForApproval('gone', t));

    expect(approvals).toHaveBeenCalledTimes(1);
  });

  it('finds an approval in either list', () => {
    const lists = queue([eventApproval()], [mailApproval({ status: 'DONE' })]);

    expect(findApproval(lists, 'event-1')?.title).toBe('Gym');
    expect(findApproval(lists, 'mail-1')?.status).toBe('DONE');
    expect(findApproval(lists, 'nobody')).toBeNull();
    expect(findApproval(null, 'event-1')).toBeNull();
  });
});

describe('answering an approval', () => {
  beforeEach(async () => {
    approvals.mockResolvedValue({ success: queue([eventApproval(), mailApproval()]) });
    agentHome.mockResolvedValue({ success: home({}, 2) });
    await store.dispatch(refreshInbox(t));
  });

  it('moves a done one to "decided" and lowers the count', async () => {
    const done = eventApproval({ status: 'DONE', link: 'https://calendar.google.com/event?eid=1' });
    (approveApproval as jest.Mock).mockResolvedValue({ success: done });

    const response = await store.dispatch(decideApproval('event-1', 'approve', t));

    expect(response.success?.status).toBe('DONE');
    expect(inbox().approvals?.pending.map((a) => a.id)).toEqual(['mail-1']);
    expect(inbox().approvals?.recent[0]).toEqual(done);
    expect(inbox().home?.pendingApprovals).toBe(1);
  });

  it('moves a rejected one too', async () => {
    (rejectApproval as jest.Mock).mockResolvedValue({ success: mailApproval({ status: 'REJECTED' }) });

    await store.dispatch(decideApproval('mail-1', 'reject', t));

    expect(rejectApproval).toHaveBeenCalledWith('mail-1', expect.anything());
    expect(inbox().approvals?.pending.map((a) => a.id)).toEqual(['event-1']);
    expect(inbox().approvals?.recent[0].status).toBe('REJECTED');
  });

  it('keeps one that came back still waiting, with the reason on it', async () => {
    const held = eventApproval({ errorKey: 'CONNECTION_CONSENT_NEEDED' });
    (approveApproval as jest.Mock).mockResolvedValue({ success: held });

    await store.dispatch(decideApproval('event-1', 'approve', t));

    expect(inbox().approvals?.pending.map((a) => a.id)).toEqual(['event-1', 'mail-1']);
    expect(inbox().approvals?.pending[0].errorKey).toBe('CONNECTION_CONSENT_NEEDED');
    expect(inbox().approvals?.recent).toHaveLength(0);
    expect(inbox().home?.pendingApprovals).toBe(2);
  });

  it('treats a failed one as final', async () => {
    const failed = eventApproval({ status: 'FAILED', errorKey: 'GOOGLE_REQUEST_FAILED' });
    (approveApproval as jest.Mock).mockResolvedValue({ success: failed });

    await store.dispatch(decideApproval('event-1', 'approve', t));

    expect(inbox().approvals?.pending.map((a) => a.id)).toEqual(['mail-1']);
    expect(inbox().approvals?.recent[0].status).toBe('FAILED');
  });

  it.each(['APPROVAL_NOT_FOUND', 'APPROVAL_CLOSED', 'APPROVAL_EXPIRED'])(
    'reads the queue again when the server says %s',
    async (errorKey) => {
      approvals.mockClear();
      (approveApproval as jest.Mock).mockResolvedValue({ error: { errorKey } });

      const response = await store.dispatch(decideApproval('event-1', 'approve', t));

      expect(response.error?.errorKey).toBe(errorKey);
      expect(approvals).toHaveBeenCalledTimes(1);
    },
  );

  it('reads once more when a read was already out as the answer came', async () => {
    let land: (value: unknown) => void = () => {};
    approvals.mockReturnValueOnce(new Promise((resolve) => (land = resolve)));
    const reading = store.dispatch(refreshInbox(t));
    (approveApproval as jest.Mock).mockResolvedValue({ success: eventApproval({ status: 'DONE' }) });

    await store.dispatch(decideApproval('event-1', 'approve', t));
    // The read that left first lands now, still saying "waiting"...
    land({ success: queue([eventApproval(), mailApproval()]) });
    await reading;
    await Promise.resolve();
    await Promise.resolve();

    // ...and one more read follows, so the last word is the server's.
    expect(approvals).toHaveBeenCalledTimes(3);
  });
});

describe('the assistant\'s own pass', () => {
  it('marks its note as read', async () => {
    agentHome.mockResolvedValue({ success: home({ unread: true, updatesChatId: 'u1' }) });
    await store.dispatch(refreshInbox(t));
    expect(hasUnreadNote(inbox())).toBe(true);
    (markAgentHomeSeen as jest.Mock).mockResolvedValue({ success: home({ unread: false, updatesChatId: 'u1' }) });

    await store.dispatch(markNoteSeen(t));

    expect(hasUnreadNote(inbox())).toBe(false);
  });

  it('lands the summary of a run and reads the queue when a note was posted', async () => {
    (runAgentPass as jest.Mock).mockResolvedValue({
      success: { outcome: 'POSTED', home: home({ enabled: true, unread: true, updatesChatId: 'u1' }, 1) },
    });

    const response = await store.dispatch(runPass(t));

    expect(response.success?.outcome).toBe('POSTED');
    expect(inbox().home?.proactive.unread).toBe(true);
    expect(approvals).toHaveBeenCalledTimes(1);
  });

  it('leaves the queue alone after a quiet run', async () => {
    (runAgentPass as jest.Mock).mockResolvedValue({ success: { outcome: 'QUIET', home: home({ enabled: true }) } });

    await store.dispatch(runPass(t));

    expect(approvals).not.toHaveBeenCalled();
  });
});

describe('connected apps', () => {
  it('reads them once, and again when asked', async () => {
    store.dispatch(ensureConnections(t));
    store.dispatch(ensureConnections(t));
    await store.dispatch(refreshConnections(t));
    expect(connections).toHaveBeenCalledTimes(1);
    expect(inbox().connections?.google.connected).toBe(true);

    await store.dispatch(refreshConnections(t));
    expect(connections).toHaveBeenCalledTimes(2);
  });

  it('keeps the error of a read that failed', async () => {
    connections.mockResolvedValue({ error: { errorKey: 'CONNECTION_UNAVAILABLE' } });

    await store.dispatch(refreshConnections(t));

    expect(inbox().connections).toBeNull();
    expect(inbox().connectionsError).toEqual({ errorKey: 'CONNECTION_UNAVAILABLE' });
  });
});

describe('signing out', () => {
  it('empties the queue, the summary and the connected apps', async () => {
    await store.dispatch(refreshInbox(t));
    await store.dispatch(refreshConnections(t));
    expect(inbox().approvals).not.toBeNull();

    store.dispatch({ type: logout.fulfilled.type });

    expect(inbox().approvals).toBeNull();
    expect(inbox().home).toBeNull();
    expect(inbox().connections).toBeNull();
    expect(inbox().inboxAsked).toBe(false);
  });

  it('drops an answer that arrives for the account that left', async () => {
    store.dispatch({ type: 'auth/bootstrap/fulfilled', payload: { email: 'first@example.com' } });
    let land: (value: unknown) => void = () => {};
    approvals.mockReturnValueOnce(new Promise((resolve) => (land = resolve)));
    const reading = store.dispatch(refreshInbox(t));

    // The first person signs out and a second one signs in before the read comes back.
    store.dispatch({ type: logout.fulfilled.type });
    store.dispatch({ type: 'auth/bootstrap/fulfilled', payload: { email: 'second@example.com' } });
    land({ success: queue([mailApproval()]) });
    await reading;

    expect(inbox().approvals).toBeNull();
  });
});
