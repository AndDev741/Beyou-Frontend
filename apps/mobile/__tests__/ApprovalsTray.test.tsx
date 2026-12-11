/**
 * "Waiting for you (n)": the tray of things the assistant wants to do and may not yet.
 *
 * Two shapes. On the dashboard it is compact and draws nothing at all when nothing waits. In
 * the assistant it is the full view, which also says when the list is empty, when it did not
 * load, and what was decided lately. In both, a card answered here stays where it was until
 * the tray goes away: a list that closed up would put the next Approve under the same thumb.
 *
 * Boundary mocked: the connections API and notify.
 */
jest.mock('@beyou/api/connections/connectionsApi');
jest.mock('../src/notify', () => ({
  notify: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() },
}));

import { Provider } from 'react-redux';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { approveApproval, getAgentHome, getApprovals } from '@beyou/api/connections/connectionsApi';
import type { Approvals } from '@beyou/types/connections/connections';
import '../src/i18n';
import { makeStore } from '../src/store';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import ApprovalsTray from '../src/connections/ApprovalsTray';
import { eventApproval, home, mailApproval, queue, taskApproval } from './fixtures/connections';

const approvals = getApprovals as jest.Mock;
const approve = approveApproval as jest.Mock;

let store: ReturnType<typeof makeStore>;

const serve = (lists: Approvals) => {
  approvals.mockResolvedValue({ success: lists });
  (getAgentHome as jest.Mock).mockResolvedValue({ success: home({}, lists.pending.length) });
};

const renderTray = async (props: { full?: boolean; divided?: boolean } = {}) => {
  const view = await render(
    <Provider store={store}>
      <BeyouThemeProvider>
        <ApprovalsTray {...props} />
      </BeyouThemeProvider>
    </Provider>,
  );
  // The tray asks for the queue itself; let that read land.
  await waitFor(() => expect(store.getState().connections.approvals ?? store.getState().connections.inboxFailed).toBeTruthy());
  return view;
};

beforeEach(() => {
  jest.clearAllMocks();
  store = makeStore();
  serve(queue([eventApproval(), mailApproval()]));
});

describe('the compact tray', () => {
  it('reads the queue once and counts what waits', async () => {
    await renderTray();

    expect(approvals).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('approvals-title')).toHaveTextContent('Waiting for you (2)');
    expect(screen.getByTestId('approval-card-event-1')).toBeTruthy();
    expect(screen.getByTestId('approval-card-mail-1')).toBeTruthy();
  });

  it('draws nothing when nothing waits', async () => {
    serve(queue([], [mailApproval({ status: 'DONE' })]));

    await renderTray();

    expect(screen.queryByTestId('approvals-tray')).toBeNull();
  });

  it('draws nothing when the queue did not load', async () => {
    approvals.mockResolvedValue({ error: { message: 'down' } });

    await renderTray();

    expect(screen.queryByTestId('approvals-tray')).toBeNull();
  });

  it('keeps an answered card in its place, saying how it ended, and counts one fewer', async () => {
    approve.mockResolvedValue({
      success: eventApproval({ status: 'DONE', link: 'https://calendar.google.com/event?eid=1' }),
    });
    await renderTray();

    await act(async () => {
      fireEvent.press(within(screen.getByTestId('approval-card-event-1')).getByTestId('approval-approve'));
    });

    await waitFor(() => expect(screen.getByTestId('approvals-title')).toHaveTextContent('Waiting for you (1)'));
    const first = screen.getByTestId('approval-card-event-1');
    expect(within(first).getByTestId('approval-status')).toHaveTextContent('Done');
    expect(within(first).getByTestId('approval-link')).toBeTruthy();
    // Still the first card: the mail's Approve did not move up under the thumb.
    const cards = screen.getAllByTestId(/^approval-card-/);
    expect(cards.map((card) => card.props.testID)).toEqual(['approval-card-event-1', 'approval-card-mail-1']);
  });

  it('stays up, without a count, once the last one here was answered', async () => {
    serve(queue([eventApproval()]));
    approve.mockResolvedValue({ success: eventApproval({ status: 'DONE' }) });
    await renderTray();

    await act(async () => {
      fireEvent.press(screen.getByTestId('approval-approve'));
    });

    await waitFor(() => expect(screen.getByTestId('approvals-title')).toHaveTextContent(/^Waiting for you$/));
    expect(screen.getByTestId('approval-card-event-1')).toBeTruthy();
  });

  it('forgets answered cards when it is drawn anew', async () => {
    serve(queue([eventApproval()], [mailApproval({ status: 'REJECTED' })]));

    await renderTray();

    expect(screen.queryByTestId('approval-card-mail-1')).toBeNull();
    expect(screen.queryByTestId('approvals-recent')).toBeNull();
  });
});

describe('the full view', () => {
  it('says so when nothing waits', async () => {
    serve(queue());

    await renderTray({ full: true });

    expect(screen.getByTestId('approvals-title')).toHaveTextContent(/^Waiting for you$/);
    expect(screen.getByTestId('approvals-empty')).toHaveTextContent('Nothing is waiting for you.');
  });

  it('lists what was decided lately under what waits', async () => {
    serve(queue([taskApproval()], [mailApproval({ status: 'DONE' }), eventApproval({ status: 'EXPIRED' })]));

    await renderTray({ full: true });

    expect(screen.getByTestId('approvals-title')).toHaveTextContent('Waiting for you (1)');
    const recent = screen.getByTestId('approvals-recent');
    expect(within(recent).getByText('Decided recently')).toBeTruthy();
    expect(within(recent).getByTestId('approval-card-mail-1')).toBeTruthy();
    expect(within(recent).getByTestId('approval-card-event-1')).toBeTruthy();
    expect(within(recent).queryByTestId('approval-card-task-1')).toBeNull();
  });

  it('does not list an answered card twice', async () => {
    serve(queue([eventApproval()]));
    approve.mockResolvedValue({ success: eventApproval({ status: 'DONE' }) });
    await renderTray({ full: true });

    await act(async () => {
      fireEvent.press(screen.getByTestId('approval-approve'));
    });

    await waitFor(() => expect(screen.getByTestId('approval-status')).toHaveTextContent('Done'));
    expect(screen.getAllByTestId('approval-card-event-1')).toHaveLength(1);
    expect(screen.queryByTestId('approvals-recent')).toBeNull();
  });

  it('says the list did not load, and reads it again on "Try again"', async () => {
    approvals.mockResolvedValueOnce({ error: { message: 'down' } });
    await renderTray({ full: true });

    expect(screen.getByText("What is waiting for you didn't load.")).toBeTruthy();
    expect(screen.queryByTestId('approvals-empty')).toBeNull();

    await act(async () => {
      fireEvent.press(screen.getByTestId('approvals-retry'));
    });

    await waitFor(() => expect(screen.getByTestId('approval-card-event-1')).toBeTruthy());
    expect(approvals).toHaveBeenCalledTimes(2);
  });
});
