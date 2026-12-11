/**
 * The assistant sheet, now that the assistant reaches outside Beyou.
 *
 * On the web these sit in the assistant's panel, above the thread and behind a header button.
 * A phone has less room, so the sheet has two more panes: what waits for the person's OK, and the
 * connected apps. The conversation itself says, in one row each and only while it is true,
 * that Google was just connected, that a note was left, and that something waits.
 *
 * Also pinned here: whoever opens the sheet can say where (the dashboard's "Read it", the
 * screen Google returns to), and a tool that queues something mid-turn shows its card before
 * the turn has finished.
 *
 * Boundary mocked: the chat and connections APIs, the stream, expo-router and notify.
 */
jest.setTimeout(20000);

jest.mock('@beyou/api/agent/agentChats', () => ({
  getAgentChats: jest.fn(),
  createAgentChat: jest.fn(),
  deleteAgentChat: jest.fn(),
  getAgentMessages: jest.fn(),
}));
jest.mock('@beyou/api/agent/agentStream', () => ({ streamAgentMessage: jest.fn() }));
jest.mock('@beyou/api/connections/connectionsApi');
const mockRouterPush = jest.fn();
jest.mock('expo-router', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: mockRouterPush }),
  useFocusEffect: (callback: () => void | (() => void)) =>
    require('react').useEffect(() => callback(), [callback]),
}));
jest.mock('../src/notify', () => ({
  notify: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() },
}));

import { Linking } from 'react-native';
import { Provider } from 'react-redux';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import {
  approveApproval,
  getAgentHome,
  getApprovals,
  getConnections,
  markAgentHomeSeen,
  startGoogleConnection,
} from '@beyou/api/connections/connectionsApi';
import type { AgentHome, Approvals, Connections } from '@beyou/types/connections/connections';
import { tutorialCompletedEnter } from '@beyou/state/user/perfilSlice';
import '../src/i18n';
import { makeStore } from '../src/store';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import AgentWidget from '../src/ui/agent/AgentWidget';
import {
  hasAgentPanelTarget,
  openAgentPanel,
  openAgentPanelAt,
  takeAgentPanelTarget,
} from '../src/ui/agent/agentPanelBus';
import { connectedNoticeSet } from '../src/connections/connectionsSlice';
import { connected, eventApproval, home, mailApproval, notConnected, queue } from './fixtures/connections';

const chats = jest.requireMock('@beyou/api/agent/agentChats');
const stream = jest.requireMock('@beyou/api/agent/agentStream');
const approvals = getApprovals as jest.Mock;
const summary = getAgentHome as jest.Mock;
const apps = getConnections as jest.Mock;
const seen = markAgentHomeSeen as jest.Mock;

let store: ReturnType<typeof makeStore>;

const serve = ({
  lists = queue(),
  proactive = {},
  connections = notConnected,
}: { lists?: Approvals; proactive?: Partial<AgentHome['proactive']>; connections?: Connections } = {}) => {
  approvals.mockResolvedValue({ success: lists });
  summary.mockResolvedValue({ success: home(proactive, lists.pending.length) });
  apps.mockResolvedValue({ success: connections });
};

const chat = (id: string, title: string) => ({
  id,
  title,
  createdAt: '2026-12-09T10:00:00',
  updatedAt: '2026-12-10T10:00:00',
});

const mount = async ({ onboarding = false } = {}) => {
  store.dispatch(tutorialCompletedEnter(!onboarding));
  return render(
    <Provider store={store}>
      <BeyouThemeProvider>
        <AgentWidget showFab={false} />
      </BeyouThemeProvider>
    </Provider>,
  );
};

/** Opens the sheet the way the bar's centre button does, and lets its reads land. */
const open = async (how: () => void = openAgentPanel) => {
  await act(async () => {
    how();
  });
  await waitFor(() => expect(store.getState().connections.home).not.toBeNull());
};

const press = async (testID: string) => {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  takeAgentPanelTarget();
  store = makeStore();
  chats.getAgentChats.mockResolvedValue({ success: [] });
  chats.getAgentMessages.mockResolvedValue({ success: [] });
  seen.mockResolvedValue({ success: home() });
  serve();
});

describe('opening the sheet', () => {
  it('reads the queue, the summary and the connected apps', async () => {
    await mount();
    await open();

    expect(approvals).toHaveBeenCalledTimes(1);
    expect(summary).toHaveBeenCalledTimes(1);
    expect(apps).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('agent-input')).toBeTruthy();
  });

  it('reads the queue again on every open, and the connected apps once', async () => {
    await mount();
    await open();
    await press('agent-close');

    await open();

    expect(approvals).toHaveBeenCalledTimes(2);
    expect(apps).toHaveBeenCalledTimes(1);
  });

  it('shows no extra row on a quiet day', async () => {
    await mount();
    await open();

    expect(screen.queryByTestId('agent-waiting-strip')).toBeNull();
    expect(screen.queryByTestId('agent-unread-note')).toBeNull();
    expect(screen.queryByTestId('agent-connected-notice')).toBeNull();
  });
});

describe('what waits for the person', () => {
  beforeEach(() => serve({ lists: queue([eventApproval(), mailApproval()]) }));

  it('is one row over the conversation, with its count', async () => {
    await mount();
    await open();

    await waitFor(() => expect(screen.getByTestId('agent-waiting-strip')).toHaveTextContent('Waiting for you (2)'));
    expect(screen.getByTestId('agent-input')).toBeTruthy();
  });

  it('opens as a pane of its own, and "back" returns to the conversation', async () => {
    await mount();
    await open();
    await waitFor(() => expect(screen.getByTestId('agent-waiting-strip')).toBeTruthy());

    await press('agent-waiting-strip');

    const pane = screen.getByTestId('agent-waiting-pane');
    expect(within(pane).getByTestId('approval-card-event-1')).toBeTruthy();
    expect(within(pane).getByTestId('approval-card-mail-1')).toBeTruthy();
    expect(screen.queryByTestId('agent-input')).toBeNull();
    expect(screen.getByLabelText('Back to the conversation')).toBeTruthy();

    await press('agent-pane-back');

    expect(screen.queryByTestId('agent-waiting-pane')).toBeNull();
    expect(screen.getByTestId('agent-input')).toBeTruthy();
  });

  it('can be answered there, and the row over the conversation counts one fewer', async () => {
    (approveApproval as jest.Mock).mockResolvedValue({ success: eventApproval({ status: 'DONE' }) });
    await mount();
    await open();
    await waitFor(() => expect(screen.getByTestId('agent-waiting-strip')).toBeTruthy());
    await press('agent-waiting-strip');

    await act(async () => {
      fireEvent.press(within(screen.getByTestId('approval-card-event-1')).getByTestId('approval-approve'));
    });
    await waitFor(() => expect(screen.getByTestId('approvals-title')).toHaveTextContent('Waiting for you (1)'));
    await press('agent-pane-back');

    expect(screen.getByTestId('agent-waiting-strip')).toHaveTextContent('Waiting for you (1)');
  });

  it('says so in the full view when nothing waits', async () => {
    serve();
    await mount();
    await open(() => openAgentPanelAt({ pane: 'waiting' }));

    expect(within(screen.getByTestId('agent-waiting-pane')).getByTestId('approvals-empty')).toBeTruthy();
  });
});

describe('connected apps in the sheet', () => {
  it('opens from the header, and "back" returns to the conversation', async () => {
    await mount();
    await open();

    await press('agent-apps');

    const pane = screen.getByTestId('agent-apps-pane');
    await waitFor(() => expect(within(pane).getByTestId('connections-account')).toHaveTextContent('Not connected'));
    expect(within(pane).queryByText(/The switches above still decide/)).toBeNull();

    await press('agent-pane-back');
    expect(screen.getByTestId('agent-input')).toBeTruthy();
  });

  it('closes the sheet as the browser takes over, so the return screen is not covered', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    (startGoogleConnection as jest.Mock).mockResolvedValue({ success: { authUrl: 'https://accounts.google.com/o/oauth2/v2/auth?x=1' } });
    await mount();
    await open();
    await press('agent-apps');
    await waitFor(() => expect(screen.getByTestId('connections-connect')).toBeTruthy());

    await press('connections-connect');

    expect(startGoogleConnection).toHaveBeenCalledWith(
      { calendar: 'READ', gmail: 'READ', client: 'MOBILE' },
      expect.anything(),
    );
    expect(openURL).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?x=1');
    await waitFor(() => expect(screen.queryByTestId('agent-apps-pane')).toBeNull());
    expect(screen.queryByTestId('agent-input')).toBeNull();
    openURL.mockRestore();
  });

  it('invites a person who has not connected yet, from the empty conversation', async () => {
    await mount();
    await open();

    await waitFor(() => expect(screen.getByTestId('agent-connect-prompt')).toHaveTextContent('Bring your mail and calendar in'));
    expect(screen.getByText('What can I help with?')).toBeTruthy();
    await press('agent-connect-prompt');

    expect(screen.getByTestId('agent-apps-pane')).toBeTruthy();
  });

  it('does not invite where connecting is not possible', async () => {
    serve({ connections: { ...notConnected, available: false } });
    await mount();
    await open();

    await waitFor(() => expect(store.getState().connections.connections).not.toBeNull());
    expect(screen.queryByTestId('agent-connect-prompt')).toBeNull();
  });

  it('talks about mail and calendar once Google reaches a source', async () => {
    serve({ connections: connected() });
    await mount();
    await open();

    await waitFor(() => expect(screen.getByText('What should we look at?')).toBeTruthy());
    expect(screen.getByText('Is there mail I should answer today?')).toBeTruthy();
    expect(screen.queryByTestId('agent-connect-prompt')).toBeNull();
  });

  it('keeps the first screen it always had while both sources are off', async () => {
    serve({ connections: connected({ calendar: 'OFF', gmail: 'OFF' }) });
    await mount();
    await open();

    await waitFor(() => expect(store.getState().connections.connections).not.toBeNull());
    expect(screen.getByText('What can I help with?')).toBeTruthy();
    expect(screen.queryByText('Is there mail I should answer today?')).toBeNull();
  });
});

describe('opening the sheet somewhere', () => {
  it('opens on the queue when asked to', async () => {
    serve({ lists: queue([eventApproval()]) });
    await mount();

    await open(() => openAgentPanelAt({ pane: 'waiting' }));

    expect(screen.getByTestId('agent-waiting-pane')).toBeTruthy();
  });

  it('opens on the connected apps when asked to', async () => {
    await mount();

    await open(() => openAgentPanelAt({ pane: 'apps' }));

    expect(screen.getByTestId('agent-apps-pane')).toBeTruthy();
  });

  it('opens on the conversation the next time, when nothing is said', async () => {
    await mount();
    await open(() => openAgentPanelAt({ pane: 'apps' }));
    await press('agent-close');

    await open();

    expect(screen.queryByTestId('agent-apps-pane')).toBeNull();
    expect(screen.getByTestId('agent-input')).toBeTruthy();
  });

  it('moves a sheet that is already open on another pane', async () => {
    serve({ lists: queue([eventApproval()]) });
    await mount();
    await open(() => openAgentPanelAt({ pane: 'apps' }));

    await act(async () => {
      openAgentPanelAt({ pane: 'waiting' });
    });

    expect(screen.getByTestId('agent-waiting-pane')).toBeTruthy();
  });

  it('opens one conversation when asked, and not the latest one', async () => {
    chats.getAgentChats.mockResolvedValue({ success: [chat('c1', 'Plan my week'), chat('updates-1', 'Updates')] });
    chats.getAgentMessages.mockImplementation(async (id: string) => ({
      success: [{ role: 'ASSISTANT', segments: [{ type: 'text', text: id === 'updates-1' ? 'Rent is due on Friday.' : 'Monday first.' }] }],
    }));
    await mount();

    await open(() => openAgentPanelAt({ chatId: 'updates-1' }));

    await waitFor(() => expect(screen.getByText('Rent is due on Friday.')).toBeTruthy());
    expect(chats.getAgentMessages).toHaveBeenCalledTimes(1);
    expect(chats.getAgentMessages).toHaveBeenCalledWith('updates-1', expect.anything());
    expect(screen.queryByText('Monday first.')).toBeNull();
    // The list of conversations is still loaded, for the history pane.
    expect(chats.getAgentChats).toHaveBeenCalledTimes(1);
  });

  it('opens for a request made before the sheet could hear it', async () => {
    openAgentPanelAt({ pane: 'waiting' });

    await mount();

    await waitFor(() => expect(screen.getByTestId('agent-waiting-pane')).toBeTruthy());
    expect(hasAgentPanelTarget()).toBe(false);
  });

  it('does not open during onboarding, whoever asks', async () => {
    openAgentPanelAt({ pane: 'waiting' });

    await mount({ onboarding: true });

    expect(screen.queryByTestId('agent-waiting-pane')).toBeNull();
    expect(screen.queryByTestId('agent-input')).toBeNull();
    expect(approvals).not.toHaveBeenCalled();
  });

  it('drops a request nobody collected within a minute', async () => {
    const realNow = Date.now.bind(Date);
    const clock = jest.spyOn(Date, 'now');
    openAgentPanelAt({ pane: 'waiting' });
    expect(hasAgentPanelTarget()).toBe(true);

    clock.mockImplementation(() => realNow() + 61_000);

    expect(hasAgentPanelTarget()).toBe(false);
    expect(takeAgentPanelTarget()).toBeNull();
    await mount();
    expect(screen.queryByTestId('agent-waiting-pane')).toBeNull();
    clock.mockRestore();
  });

  it('hands a target over once', () => {
    openAgentPanelAt({ chatId: 'updates-1' });

    expect(takeAgentPanelTarget()).toEqual({ chatId: 'updates-1' });
    expect(takeAgentPanelTarget()).toBeNull();
  });
});

describe('a note the assistant left on its own', () => {
  beforeEach(() => {
    serve({ proactive: { enabled: true, unread: true, updatesChatId: 'updates-1' } });
    chats.getAgentChats.mockResolvedValue({ success: [chat('c1', 'Plan my week'), chat('updates-1', 'Updates')] });
    chats.getAgentMessages.mockImplementation(async (id: string) => ({
      success: [{ role: 'ASSISTANT', segments: [{ type: 'text', text: id === 'updates-1' ? 'Rent is due on Friday.' : 'Monday first.' }] }],
    }));
    seen.mockResolvedValue({ success: home({ enabled: true, unread: false, updatesChatId: 'updates-1' }) });
  });

  it('is announced over another conversation, and "Read it" opens it and marks it read', async () => {
    await mount();
    await open();
    await waitFor(() => expect(screen.getByText('Monday first.')).toBeTruthy());

    expect(screen.getByTestId('agent-unread-note')).toHaveTextContent(/The assistant left you a note while you were away\./);
    expect(seen).not.toHaveBeenCalled();

    await press('agent-unread-open');

    await waitFor(() => expect(screen.getByText('Rent is due on Friday.')).toBeTruthy());
    await waitFor(() => expect(seen).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByTestId('agent-unread-note')).toBeNull());
    expect(store.getState().connections.home?.proactive.unread).toBe(false);
  });

  it('is marked read when the sheet is opened straight on it', async () => {
    await mount();

    await open(() => openAgentPanelAt({ chatId: 'updates-1' }));

    await waitFor(() => expect(seen).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('agent-unread-note')).toBeNull();
  });

  it('is not marked read while the person is on another pane', async () => {
    await mount();

    await open(() => openAgentPanelAt({ pane: 'apps' }));
    await waitFor(() => expect(store.getState().connections.home?.proactive.unread).toBe(true));

    expect(seen).not.toHaveBeenCalled();
  });
});

describe('back from Google', () => {
  it('says Google is connected once, until the sheet is closed', async () => {
    serve({ connections: connected() });
    await mount();
    await act(async () => {
      store.dispatch(connectedNoticeSet(true));
    });

    await open(() => openAgentPanelAt({}));

    expect(screen.getByTestId('agent-connected-notice')).toHaveTextContent(
      'Google is connected. Ask about your mail or your calendar.',
    );

    await press('agent-close');
    expect(store.getState().connections.connectedNotice).toBe(false);
    await open();
    expect(screen.queryByTestId('agent-connected-notice')).toBeNull();
  });

  it('stops saying it once a message is sent', async () => {
    serve({ connections: connected() });
    chats.createAgentChat.mockResolvedValue({ success: chat('new1', 'New chat') });
    stream.streamAgentMessage.mockImplementation(() => new Promise(() => {}));
    await mount();
    await act(async () => {
      store.dispatch(connectedNoticeSet(true));
    });
    await open(() => openAgentPanelAt({}));
    expect(screen.getByTestId('agent-connected-notice')).toBeTruthy();

    await act(async () => {
      fireEvent.changeText(screen.getByTestId('agent-input'), 'what is on my calendar?');
    });
    await press('agent-send');

    await waitFor(() => expect(screen.queryByTestId('agent-connected-notice')).toBeNull());
  });
});

describe('a tool that queues something while the assistant is still talking', () => {
  type Handlers = {
    onTool: (event: { tool: string; status: 'started' | 'finished'; domains?: string[]; approvalId?: string }) => void;
    onDone: (segments: unknown[]) => void;
  };

  /**
   * A stream event, and the frame after it. The hook draws what arrived on the next animation
   * frame, so a burst of tokens costs one render.
   */
  const emit = async (fire: () => void) => {
    await act(async () => {
      fire();
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    });
  };

  const startTurn = async () => {
    let handlers!: Handlers;
    chats.createAgentChat.mockResolvedValue({ success: chat('new1', 'New chat') });
    stream.streamAgentMessage.mockImplementation((_id: string, _text: string, given: Handlers) => {
      handlers = given;
      return new Promise(() => {});
    });
    await mount();
    await open();
    await act(async () => {
      fireEvent.changeText(screen.getByTestId('agent-input'), 'put the gym on my calendar');
    });
    await press('agent-send');
    return handlers;
  };

  it('reads the queue as the tool finishes and draws the card before the turn ends', async () => {
    const handlers = await startTurn();
    approvals.mockClear();
    serve({ lists: queue([eventApproval()]) });

    await emit(() => handlers.onTool({ tool: 'queueGoogleCalendarEvent', status: 'started' }));
    expect(approvals).not.toHaveBeenCalled();
    expect(screen.getByText('Event waiting for your OK')).toBeTruthy();

    await emit(() =>
      handlers.onTool({
        tool: 'queueGoogleCalendarEvent',
        status: 'finished',
        domains: ['approvals'],
        approvalId: 'event-1',
      }),
    );

    const card = await screen.findByTestId('approval-card-event-1');
    expect(within(card).getByTestId('approval-approve')).toBeEnabled();
    expect(approvals).toHaveBeenCalledTimes(1);
    // The row over the conversation learned about it from the same read.
    expect(screen.getByTestId('agent-waiting-strip')).toHaveTextContent('Waiting for you (1)');
  });

  it('keeps the card when the turn ends and the stored segments take over', async () => {
    const handlers = await startTurn();
    serve({ lists: queue([eventApproval()]) });
    const queued = {
      type: 'tool',
      tool: 'queueGoogleCalendarEvent',
      status: 'finished',
      domains: ['approvals'],
      approvalId: 'event-1',
    };
    await emit(() => handlers.onTool(queued as never));
    await screen.findByTestId('approval-card-event-1');

    await act(async () => {
      handlers.onDone([queued, { type: 'text', text: 'It waits for your OK.' }]);
    });

    await waitFor(() => expect(screen.getByText('It waits for your OK.')).toBeTruthy());
    expect(screen.getAllByTestId('approval-card-event-1')).toHaveLength(1);
  });

  it('leaves the queue alone for a tool that touched something else', async () => {
    const handlers = await startTurn();
    approvals.mockClear();

    await emit(() => handlers.onTool({ tool: 'searchGmail', status: 'finished' }));

    expect(screen.getByText('Mail searched')).toBeTruthy();
    expect(approvals).not.toHaveBeenCalled();
  });
});

describe('an older conversation that queued something', () => {
  it('reads the queue again as it opens, since the approval may have moved since', async () => {
    serve({ lists: queue([], [mailApproval({ status: 'DONE' })]) });
    chats.getAgentChats.mockResolvedValue({ success: [chat('c1', 'Reply to Ana')] });
    chats.getAgentMessages.mockResolvedValue({
      success: [
        { role: 'USER', segments: [{ type: 'text', text: 'answer Ana' }] },
        {
          role: 'ASSISTANT',
          segments: [{ type: 'tool', tool: 'queueEmail', domains: ['approvals'], approvalId: 'mail-1' }],
        },
      ],
    });
    await mount();

    await open();

    const card = await screen.findByTestId('approval-card-mail-1');
    expect(within(card).getByTestId('approval-status')).toHaveTextContent('Done');
    // Once for the open, once for the stored turn. Reads that overlap share one request.
    expect(approvals.mock.calls.length).toBeGreaterThanOrEqual(1);
    expect(approvals.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it('does not read it again for a conversation that queued nothing', async () => {
    chats.getAgentChats.mockResolvedValue({ success: [chat('c1', 'Plan my week')] });
    chats.getAgentMessages.mockResolvedValue({
      success: [{ role: 'ASSISTANT', segments: [{ type: 'tool', tool: 'getUserRoutines' }] }],
    });
    await mount();

    await open();
    await waitFor(() => expect(screen.getByText('Routines checked')).toBeTruthy());

    expect(approvals).toHaveBeenCalledTimes(1);
  });
});

/**
 * The server's hints once linked `/assistant` for the queue and for the connected apps, when
 * the web had a page by that name. The phone never had that screen, so the link used to close
 * the sheet and push a route nobody answers. It means this sheet, so it stays in it.
 */
describe('a reply that links the assistant itself', () => {
  const reply = (label: string) => ({
    success: [{ role: 'ASSISTANT', segments: [{ type: 'text', text: `See [${label}](/assistant).` }] }],
  });

  beforeEach(() => {
    chats.getAgentChats.mockResolvedValue({ success: [chat('c1', 'Reply to Ana')] });
  });

  it('shows the queue while something waits, without leaving the sheet', async () => {
    serve({ lists: queue([mailApproval()]) });
    chats.getAgentMessages.mockResolvedValue(reply('Waiting for you'));
    await mount();
    await open();

    await act(async () => {
      fireEvent.press(await screen.findByText('Waiting for you'));
    });

    expect(within(screen.getByTestId('agent-waiting-pane')).getByTestId('approval-card-mail-1')).toBeTruthy();
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it('shows the connected apps when nothing waits', async () => {
    chats.getAgentMessages.mockResolvedValue(reply('Connected apps'));
    await mount();
    await open();

    await act(async () => {
      fireEvent.press(await screen.findByText('Connected apps'));
    });

    expect(screen.getByTestId('agent-apps-pane')).toBeTruthy();
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it('still closes the sheet and goes there for any other page', async () => {
    chats.getAgentMessages.mockResolvedValue({
      success: [{ role: 'ASSISTANT', segments: [{ type: 'text', text: 'See [your routines](/routines).' }] }],
    });
    await mount();
    await open();

    await act(async () => {
      fireEvent.press(await screen.findByText('your routines'));
    });

    expect(mockRouterPush).toHaveBeenCalledWith('/routines');
  });
});
