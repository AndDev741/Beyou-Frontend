/**
 * The outside-app tools inside an assistant turn.
 *
 * Reading Google is a chip like any other read. Queuing something is different from every
 * other write: nothing happened yet, so there is no page to link to. The segment carries the
 * id of an approval and the turn draws that approval's card where the tool ran, with its two
 * buttons while it waits and with how it ended after. That holds for any tool name, because
 * the assistant's own pass stores segments under a name the registry has never heard of.
 *
 * Boundary mocked: the connections API, expo-router and notify.
 */
jest.mock('expo-router', () => ({
  useFocusEffect: (callback: () => void | (() => void)) =>
    require('react').useEffect(() => callback(), [callback]),
  useRouter: () => ({ push: jest.fn() }),
  usePathname: () => '/',
}));
jest.mock('@beyou/api/connections/connectionsApi');
jest.mock('../src/notify', () => ({
  notify: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() },
}));

import { Provider } from 'react-redux';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { approveApproval, getAgentHome, getApprovals } from '@beyou/api/connections/connectionsApi';
import type { agentSegment } from '@beyou/types/agent/chatType';
import type { Approvals } from '@beyou/types/connections/connections';
import i18n from '../src/i18n';
import { makeStore } from '../src/store';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import AgentSegments from '../src/ui/agent/AgentSegments';
import { inboxLoaded } from '../src/connections/connectionsSlice';
import { eventApproval, home, mailApproval, queue, taskApproval } from './fixtures/connections';

const approvals = getApprovals as jest.Mock;
const onInternalLink = jest.fn();
let store: ReturnType<typeof makeStore>;

const renderSegments = async (segments: agentSegment[]) =>
  render(
    <Provider store={store}>
      <BeyouThemeProvider>
        <AgentSegments segments={segments} onInternalLink={onInternalLink} />
      </BeyouThemeProvider>
    </Provider>,
  );

/** The queue as the server holds it, already read into the store. The card asks once more as it mounts. */
const serve = (lists: Approvals) => {
  store.dispatch(inboxLoaded({ approvals: lists, home: home({}, lists.pending.length) }));
  approvals.mockResolvedValue({ success: lists });
  (getAgentHome as jest.Mock).mockResolvedValue({ success: home({}, lists.pending.length) });
};

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
  store = makeStore();
  serve(queue([eventApproval(), mailApproval(), taskApproval()]));
});

describe('the six tool names, wherever a chip is drawn', () => {
  it.each([
    ['getGoogleCalendar', 'Google Calendar checked', 'Google Agenda consultado'],
    ['searchGmail', 'Mail searched', 'E-mails pesquisados'],
    ['readGmailMessage', 'Email read', 'E-mail lido'],
    ['getPendingApprovals', 'Waiting list checked', null],
    ['queueGoogleCalendarEvent', 'Event waiting for your OK', null],
    ['queueEmail', 'Email waiting for your OK', null],
  ])('%s reads as a sentence in both languages', async (tool, english, portuguese) => {
    const view = await renderSegments([{ type: 'tool', tool, status: 'finished' }]);

    expect(screen.getByText(english)).toBeTruthy();
    expect(screen.queryByText(tool)).toBeNull();
    await view.unmount();

    await i18n.changeLanguage('pt');
    await renderSegments([{ type: 'tool', tool, status: 'finished' }]);
    // Never the raw name, and never the English sentence left in place.
    expect(screen.queryByText(tool)).toBeNull();
    expect(screen.queryByText(english)).toBeNull();
    if (portuguese) expect(screen.getByText(portuguese)).toBeTruthy();
  });

  it.each(['getGoogleCalendar', 'searchGmail', 'readGmailMessage', 'getPendingApprovals'])(
    'draws %s as a chip with no page to open',
    async (tool) => {
      await renderSegments([{ type: 'tool', tool, status: 'finished', domains: ['approvals'] }]);

      // `getGoogleCalendar` has "Calendar" in its name and must not link to Beyou's calendar.
      expect(screen.queryByLabelText('Calendar')).toBeNull();
      expect(screen.queryByTestId(/^approval-card-/)).toBeNull();
    },
  );

  it.each(['queueGoogleCalendarEvent', 'queueEmail'])(
    'draws %s without an approval id as a chip, with no page to open',
    async (tool) => {
      await renderSegments([{ type: 'tool', tool, status: 'finished' }]);

      expect(screen.queryByLabelText('Calendar')).toBeNull();
      expect(screen.queryByTestId(/^approval-card-/)).toBeNull();
      expect(approvals).not.toHaveBeenCalled();
    },
  );
});

describe('a tool that queued something', () => {
  it.each([
    ['queueGoogleCalendarEvent', 'event-1', 'Gym'],
    ['queueEmail', 'mail-1', 'Reply to Ana'],
    // What the assistant's own pass stores. The registry has no such tool.
    ['queueCalendarTask', 'task-1', 'Pay the rent'],
    ['somethingNobodyHasHeardOf', 'event-1', 'Gym'],
  ])('%s draws the approval card, with both answers', async (tool, approvalId, title) => {
    await renderSegments([{ type: 'tool', tool, status: 'finished', domains: ['approvals'], approvalId }]);

    const card = screen.getByTestId(`approval-card-${approvalId}`);
    expect(card).toHaveTextContent(new RegExp(title));
    expect(within(card).getByTestId('approval-approve')).toBeEnabled();
    expect(within(card).getByTestId('approval-reject')).toBeEnabled();
    // The card replaces the chip, and nothing links to a page where nothing was written.
    expect(screen.queryByText('Event waiting for your OK')).toBeNull();
    expect(screen.queryByLabelText('Calendar')).toBeNull();
  });

  it('shows the state the queue holds now, and moves when the card is answered', async () => {
    (approveApproval as jest.Mock).mockResolvedValue({
      success: eventApproval({ status: 'DONE', link: 'https://calendar.google.com/event?eid=1' }),
    });
    await renderSegments([
      { type: 'text', text: 'I queued it for you.' },
      { type: 'tool', tool: 'queueGoogleCalendarEvent', status: 'finished', approvalId: 'event-1' },
    ]);

    expect(screen.getByText('I queued it for you.')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('approval-approve'));
    });

    await waitFor(() => expect(screen.getByTestId('approval-status')).toHaveTextContent('Done'));
    expect(approveApproval).toHaveBeenCalledWith('event-1', expect.anything());
    expect(screen.getByTestId('approval-link')).toBeTruthy();
    expect(screen.queryByTestId('approval-approve')).toBeNull();
  });

  it('draws an approval decided elsewhere as it ended', async () => {
    serve(queue([], [mailApproval({ status: 'REJECTED' })]));

    await renderSegments([{ type: 'tool', tool: 'queueEmail', status: 'finished', approvalId: 'mail-1' }]);

    expect(screen.getByTestId('approval-status')).toHaveTextContent('Rejected');
    expect(screen.queryByTestId('approval-approve')).toBeNull();
  });

  it('hands a link into the app to the sheet, which closes on the way', async () => {
    serve(queue([], [taskApproval({ status: 'DONE', link: '/calendar?date=2026-12-12' })]));
    await renderSegments([{ type: 'tool', tool: 'queueCalendarTask', status: 'finished', approvalId: 'task-1' }]);

    await act(async () => {
      fireEvent.press(screen.getByTestId('approval-link'));
    });

    expect(onInternalLink).toHaveBeenCalledWith('/calendar?date=2026-12-12');
  });

  it('stays a chip while the tool is still running', async () => {
    await renderSegments([
      { type: 'tool', tool: 'queueGoogleCalendarEvent', status: 'started', approvalId: 'event-1' },
    ]);

    expect(screen.queryByTestId('approval-card-event-1')).toBeNull();
    expect(screen.getByText('Event waiting for your OK')).toBeTruthy();
  });

  it('stays a failed chip when the tool failed', async () => {
    await renderSegments([
      { type: 'tool', tool: 'queueEmail', status: 'finished', error: 'GOOGLE_REQUEST_FAILED', approvalId: 'mail-1' },
    ]);

    expect(screen.queryByTestId('approval-card-mail-1')).toBeNull();
    expect(screen.getByText(/Email waiting for your OK · /)).toBeTruthy();
  });

  it('asks the queue once for an id it does not hold, then draws the card', async () => {
    const fresh = eventApproval({ id: 'event-2', title: 'Dentist' });
    let land: (value: unknown) => void = () => {};
    approvals.mockReturnValue(new Promise((resolve) => (land = resolve)));

    await renderSegments([
      { type: 'tool', tool: 'queueGoogleCalendarEvent', status: 'finished', approvalId: 'event-2' },
    ]);

    // Until the read lands it is the chip the tool would have been.
    expect(screen.getByText('Event waiting for your OK')).toBeTruthy();
    expect(screen.queryByTestId('approval-old')).toBeNull();
    await act(async () => {
      land({ success: queue([eventApproval(), fresh]) });
    });
    await waitFor(() => expect(screen.getByTestId('approval-card-event-2')).toHaveTextContent(/Dentist/));
    expect(approvals).toHaveBeenCalledTimes(1);
  });

  it('says an approval settled long ago was decided a while ago, under its chip', async () => {
    await renderSegments([
      { type: 'tool', tool: 'queueEmail', status: 'finished', approvalId: 'long-gone' },
    ]);

    await waitFor(() => expect(screen.getByTestId('approval-old')).toHaveTextContent('This was decided a while ago.'));
    expect(screen.getByText('Email waiting for your OK')).toBeTruthy();
    expect(screen.queryByTestId(/^approval-card-/)).toBeNull();
  });
});
