/**
 * Connected apps: Google, what the assistant may do with Calendar and with Gmail, and the
 * switch that lets it look on its own.
 *
 * The block is where a person hands over their mail, so the rules that protect them are the
 * ones pinned: Google is opened in the system browser with the phone named as the client, an
 * address that is no web address is never opened, a level Google has not agreed to sends the
 * person to Google and saves nothing, Disconnect asks first, and the pass can always be
 * turned off.
 *
 * Boundary mocked: the connections API, notify and the assistant bus.
 */
jest.mock('@beyou/api/connections/connectionsApi');
jest.mock('../src/notify', () => ({
  notify: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() },
}));
jest.mock('../src/ui/agent/agentPanelBus', () => ({ openAgentPanelAt: jest.fn() }));

import { Alert, AppState, Linking } from 'react-native';
import { Provider } from 'react-redux';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import {
  disconnectBefree,
  disconnectGoogle,
  disconnectNotion,
  getAgentHome,
  getApprovals,
  getConnections,
  runAgentPass,
  setAgentProactive,
  setBefreeLevel,
  setGoogleSourceLevel,
  setNotionLevel,
  startBefreeConnection,
  startGoogleConnection,
  startNotionConnection,
} from '@beyou/api/connections/connectionsApi';
import type { AgentHome, Connections } from '@beyou/types/connections/connections';
import '../src/i18n';
import { notify } from '../src/notify';
import { makeStore } from '../src/store';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import { openAgentPanelAt } from '../src/ui/agent/agentPanelBus';
import ConnectedApps from '../src/connections/ConnectedApps';
import { befree, connected, home, notConnected, notion, queue } from './fixtures/connections';

const start = startGoogleConnection as jest.Mock;
const setLevel = setGoogleSourceLevel as jest.Mock;
const readConnections = getConnections as jest.Mock;
const readHome = getAgentHome as jest.Mock;

const GOOGLE = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=x&state=gconn.m.ticket-1';

let store: ReturnType<typeof makeStore>;
let openURL: jest.SpyInstance;
let alert: jest.SpyInstance;
let appStateHandler: ((state: string) => void) | null;
const onLeaving = jest.fn();

const serve = (connections: Connections, summary: AgentHome = home()) => {
  readConnections.mockResolvedValue({ success: connections });
  readHome.mockResolvedValue({ success: summary });
};

const renderBlock = async (props: { secondBrainNote?: boolean } = {}) => {
  const view = await render(
    <Provider store={store}>
      <BeyouThemeProvider>
        <ConnectedApps onLeaving={onLeaving} {...props} />
      </BeyouThemeProvider>
    </Provider>,
  );
  await waitFor(() => expect(screen.queryByTestId('connections-loading')).toBeNull());
  return view;
};

const press = async (testID: string) => {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
};

/**
 * Whether the pass's switch takes a tap. The native switch carries `disabled` as a prop of its
 * own and no accessibility state, so the `toBeDisabled` matcher has nothing to read on it.
 */
const switchDisabled = (): boolean => screen.getByTestId('proactive-switch').props.disabled === true;

/** The button of the confirmation the block last put up. */
const answerAlert = async (style: 'cancel' | 'destructive') => {
  const buttons = alert.mock.calls[alert.mock.calls.length - 1][2] as { style?: string; onPress?: () => void }[];
  await act(async () => {
    buttons.find((button) => button.style === style)?.onPress?.();
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  store = makeStore();
  appStateHandler = null;
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_event: string, handler: (state: string) => void) => {
    appStateHandler = handler;
    return { remove: jest.fn() };
  }) as never);
  serve(notConnected);
  (getApprovals as jest.Mock).mockResolvedValue({ success: queue() });
  start.mockResolvedValue({ success: { authUrl: GOOGLE } });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('before Google is connected', () => {
  it('says so, offers both sources on "Read", and shows the privacy line', async () => {
    await renderBlock();

    expect(screen.getByText('Connected apps')).toBeTruthy();
    expect(screen.getByTestId('connections-account')).toHaveTextContent('Not connected');
    expect(screen.getByTestId('connections-level-GOOGLE_CALENDAR-READ')).toBeSelected();
    expect(screen.getByTestId('connections-level-GMAIL-READ')).toBeSelected();
    expect(screen.getByTestId('connections-privacy-notice')).toHaveTextContent(
      /What the assistant reads from your mail and calendar is sent to the external AI provider\. Beyou stores no mail\./,
    );
    expect(screen.queryByTestId('connections-disconnect')).toBeNull();
    expect(readConnections).toHaveBeenCalledTimes(1);
  });

  it('opens Google in the system browser, as the phone, and tells its host it is leaving', async () => {
    await renderBlock();

    await press('connections-connect');

    expect(start).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith({ calendar: 'READ', gmail: 'READ', client: 'MOBILE' }, expect.anything());
    expect(openURL).toHaveBeenCalledWith(GOOGLE);
    expect(onLeaving).toHaveBeenCalledTimes(1);
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('asks for the levels the person picked, and saves nothing on the way', async () => {
    await renderBlock();

    await press('connections-level-GOOGLE_CALENDAR-OFF');
    await press('connections-level-GMAIL-ACT');
    expect(screen.getByTestId('connections-detail-GMAIL')).toHaveTextContent(
      'It reads your mail and sends messages after your OK.',
    );
    expect(setLevel).not.toHaveBeenCalled();

    await press('connections-connect');

    expect(start).toHaveBeenCalledWith({ calendar: 'OFF', gmail: 'ACT', client: 'MOBILE' }, expect.anything());
  });

  it('will not connect with both sources off', async () => {
    await renderBlock();

    await press('connections-level-GOOGLE_CALENDAR-OFF');
    await press('connections-level-GMAIL-OFF');

    expect(screen.getByText('Leave at least one of the two on to connect.')).toBeTruthy();
    expect(screen.getByTestId('connections-connect')).toBeDisabled();
    await press('connections-connect');
    expect(start).not.toHaveBeenCalled();
  });

  it.each([
    ['a path of the server', '/google-connected?code=stub&state=gconn.m.ticket-1'],
    ['a link into the app', 'beyou://google-connected?code=stub'],
    ['a script', 'javascript:alert(1)'],
    ['nothing', undefined],
  ])('does not open %s, and says connecting is not available', async (_what, authUrl) => {
    start.mockResolvedValue({ success: { authUrl } });
    await renderBlock();

    await press('connections-connect');

    expect(openURL).not.toHaveBeenCalled();
    expect(onLeaving).not.toHaveBeenCalled();
    expect(notify.error).toHaveBeenCalledWith("Connecting Google isn't available right now.");
    // And the button works again.
    expect(screen.getByTestId('connections-connect')).toBeEnabled();
  });

  it('puts a refusal to start in words', async () => {
    start.mockResolvedValue({ error: { errorKey: 'CONNECTION_UNAVAILABLE' } });
    await renderBlock();

    await press('connections-connect');

    expect(notify.error).toHaveBeenCalledWith("Connecting Google isn't available right now.");
    expect(openURL).not.toHaveBeenCalled();
  });

  it('says so when the phone cannot open the browser', async () => {
    openURL.mockRejectedValue(new Error('no browser'));
    await renderBlock();

    await press('connections-connect');

    expect(notify.error).toHaveBeenCalledWith("Connecting Google isn't available right now.");
    expect(onLeaving).not.toHaveBeenCalled();
    expect(screen.getByTestId('connections-connect')).toBeEnabled();
  });

  it('starts one trip however fast Connect is tapped', async () => {
    let answer: (value: unknown) => void = () => {};
    start.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await renderBlock();

    await press('connections-connect');
    expect(screen.getByText('Opening Google…')).toBeTruthy();
    await press('connections-connect');
    await press('connections-level-GMAIL-ACT');

    expect(start).toHaveBeenCalledTimes(1);
    await act(async () => {
      answer({ success: { authUrl: GOOGLE } });
    });
    expect(openURL).toHaveBeenCalledTimes(1);
  });
});

describe('where connecting is not possible', () => {
  it('says so and offers no controls, no privacy line and no pass', async () => {
    serve({ ...notConnected, available: false }, home({ available: false }));

    await renderBlock();

    expect(screen.getByTestId('connections-unavailable')).toHaveTextContent("Connecting Google isn't available here yet.");
    expect(screen.queryByTestId('connections-connect')).toBeNull();
    expect(screen.queryByTestId('connections-level-GMAIL')).toBeNull();
    expect(screen.queryByTestId('connections-privacy-notice')).toBeNull();
    expect(screen.queryByTestId('proactive')).toBeNull();
  });

  it('still lets a connection made earlier be lowered and removed', async () => {
    serve({ ...connected(), available: false });

    await renderBlock();

    expect(screen.queryByTestId('connections-unavailable')).toBeNull();
    expect(screen.getByTestId('connections-level-GMAIL-OFF')).toBeEnabled();
    expect(screen.getByTestId('connections-disconnect')).toBeTruthy();
  });
});

describe('once Google is connected', () => {
  beforeEach(() => serve(connected()));

  it('names the account and shows the level of each source', async () => {
    serve(connected({ calendar: 'ACT', gmail: 'OFF' }));

    await renderBlock();

    expect(screen.getByTestId('connections-account')).toHaveTextContent('Connected as person@gmail.com');
    expect(screen.getByTestId('connections-level-GOOGLE_CALENDAR-ACT')).toBeSelected();
    expect(screen.getByTestId('connections-level-GMAIL-OFF')).toBeSelected();
    expect(screen.getByTestId('connections-detail-GOOGLE_CALENDAR')).toHaveTextContent(
      'It reads your events and creates new ones after your OK.',
    );
    expect(screen.getByTestId('connections-detail-GMAIL')).toHaveTextContent("The assistant doesn't see your mail.");
    expect(screen.queryByTestId('connections-connect')).toBeNull();
  });

  it('saves a level at once and reads the pass again, since it depends on what may be read', async () => {
    setLevel.mockResolvedValue({ success: connected({ gmail: 'OFF' }) });
    await renderBlock();
    readHome.mockClear();

    await press('connections-level-GMAIL-OFF');

    expect(setLevel).toHaveBeenCalledWith('GMAIL', 'OFF', expect.anything());
    await waitFor(() => expect(screen.getByTestId('connections-level-GMAIL-OFF')).toBeSelected());
    expect(notify.success).toHaveBeenCalledWith('Saved.');
    expect(start).not.toHaveBeenCalled();
    expect(readHome).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the level tapped is the one in effect', async () => {
    await renderBlock();

    await press('connections-level-GMAIL-READ');

    expect(setLevel).not.toHaveBeenCalled();
  });

  it('sends the person to Google when the level goes past what Google agreed to', async () => {
    setLevel.mockResolvedValue({ error: { errorKey: 'CONNECTION_CONSENT_NEEDED' } });
    await renderBlock();

    await press('connections-level-GMAIL-ACT');

    await waitFor(() => expect(openURL).toHaveBeenCalledWith(GOOGLE));
    expect(notify.info).toHaveBeenCalledWith('Google has to ask you for this permission. Taking you there now.');
    // The level asked for, next to the other source as it stands.
    expect(start).toHaveBeenCalledWith({ calendar: 'READ', gmail: 'ACT', client: 'MOBILE' }, expect.anything());
    expect(onLeaving).toHaveBeenCalledTimes(1);
    expect(notify.error).not.toHaveBeenCalled();
    // Nothing was saved: the control shows the level still in effect.
    expect(screen.getByTestId('connections-level-GMAIL-READ')).toBeSelected();
  });

  it('puts any other refusal in words and leaves the level where it was', async () => {
    setLevel.mockResolvedValue({ error: { errorKey: 'CONNECTION_NOT_CONNECTED' } });
    await renderBlock();

    await press('connections-level-GOOGLE_CALENDAR-ACT');

    await waitFor(() => expect(notify.error).toHaveBeenCalledWith("Google isn't connected. Connect it first."));
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByTestId('connections-level-GOOGLE_CALENDAR-READ')).toBeSelected();
  });

  it('asks before disconnecting, and does nothing on "Cancel"', async () => {
    await renderBlock();

    await press('connections-disconnect');

    expect(alert).toHaveBeenCalledWith(
      'Disconnect Google?',
      'The assistant stops reading your mail and calendar. Beyou hands the permission back to Google and deletes what it kept for this connection.',
      expect.any(Array),
    );
    expect(disconnectGoogle).not.toHaveBeenCalled();

    await answerAlert('cancel');
    expect(disconnectGoogle).not.toHaveBeenCalled();
  });

  it('disconnects after the yes', async () => {
    (disconnectGoogle as jest.Mock).mockResolvedValue({ success: notConnected });
    await renderBlock();

    await press('connections-disconnect');
    await answerAlert('destructive');

    expect(disconnectGoogle).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId('connections-account')).toHaveTextContent('Not connected'));
    expect(notify.success).toHaveBeenCalledWith('Google is disconnected.');
    expect(screen.getByTestId('connections-connect')).toBeTruthy();
  });

  it('keeps the connection on screen when disconnecting failed', async () => {
    (disconnectGoogle as jest.Mock).mockResolvedValue({ error: { message: 'Network down' } });
    await renderBlock();

    await press('connections-disconnect');
    await answerAlert('destructive');

    await waitFor(() => expect(notify.error).toHaveBeenCalled());
    expect(screen.getByTestId('connections-account')).toHaveTextContent('Connected as person@gmail.com');
  });

  it('offers "Connect again" when Google stopped accepting the connection', async () => {
    serve(connected({ calendar: 'ACT', gmail: 'OFF' }, { needsReconnect: true }));
    await renderBlock();

    expect(screen.getByText('Google stopped accepting this connection. Connect again and it picks up where it was.')).toBeTruthy();
    await press('connections-reconnect');

    expect(start).toHaveBeenCalledWith({ calendar: 'ACT', gmail: 'OFF', client: 'MOBILE' }, expect.anything());
    expect(openURL).toHaveBeenCalledWith(GOOGLE);
  });

  it('asks to read both when it connects again with everything off', async () => {
    serve(connected({ calendar: 'OFF', gmail: 'OFF' }, { needsReconnect: true }));
    await renderBlock();

    await press('connections-reconnect');

    expect(start).toHaveBeenCalledWith({ calendar: 'READ', gmail: 'READ', client: 'MOBILE' }, expect.anything());
  });

  it('reads the state again when the person comes back to the app', async () => {
    await renderBlock();
    readConnections.mockClear();
    readConnections.mockResolvedValue({ success: connected({ gmail: 'ACT' }) });

    await act(async () => {
      appStateHandler?.('background');
    });
    expect(readConnections).not.toHaveBeenCalled();
    await act(async () => {
      appStateHandler?.('active');
    });

    await waitFor(() => expect(screen.getByTestId('connections-level-GMAIL-ACT')).toBeSelected());
    expect(readConnections).toHaveBeenCalledTimes(1);
  });
});

describe('the pass the assistant makes on its own', () => {
  it('is off to begin with, with no "Run now"', async () => {
    serve(connected(), home({ available: true, enabled: false }));

    await renderBlock();

    expect(screen.getByTestId('proactive-switch')).toHaveProp('value', false);
    expect(switchDisabled()).toBe(false);
    expect(screen.getByTestId('proactive-detail')).toHaveTextContent(/Each morning it looks at new mail/);
    expect(screen.queryByTestId('proactive-run')).toBeNull();
  });

  it('turns on, and then offers "Run now" with the time of the last run', async () => {
    serve(connected(), home({ available: true, enabled: false }));
    (setAgentProactive as jest.Mock).mockResolvedValue({ success: home({ available: true, enabled: true }) });
    await renderBlock();

    await act(async () => {
      fireEvent(screen.getByTestId('proactive-switch'), 'valueChange', true);
    });

    expect(setAgentProactive).toHaveBeenCalledWith(true, expect.anything());
    await waitFor(() => expect(screen.getByTestId('proactive-run')).toBeTruthy());
    expect(screen.getByTestId('proactive-switch')).toHaveProp('value', true);
    expect(screen.getByTestId('proactive-last-run')).toHaveTextContent("It hasn't run yet.");
  });

  it('writes when it last ran', async () => {
    serve(connected(), home({ available: true, enabled: true, lastRunAt: '2026-12-10T08:00:00Z' }));

    await renderBlock();

    expect(screen.getByTestId('proactive-last-run')).toHaveTextContent(/^Last run: .*10/);
  });

  it('goes back to where it was when the switch could not be saved', async () => {
    serve(connected(), home({ available: true, enabled: false }));
    (setAgentProactive as jest.Mock).mockResolvedValue({ error: { message: 'Network down' } });
    await renderBlock();

    await act(async () => {
      fireEvent(screen.getByTestId('proactive-switch'), 'valueChange', true);
    });

    await waitFor(() => expect(notify.error).toHaveBeenCalled());
    expect(screen.getByTestId('proactive-switch')).toHaveProp('value', false);
  });

  it('cannot be turned on while nothing may be read, and says what is missing', async () => {
    serve(connected({ calendar: 'OFF', gmail: 'OFF' }), home({ available: false, enabled: false }));

    await renderBlock();

    expect(switchDisabled()).toBe(true);
    expect(screen.getByTestId('proactive-detail')).toHaveTextContent(
      'Connect Google and leave reading on for mail or calendar to use this.',
    );
    expect(screen.queryByTestId('proactive-run')).toBeNull();
  });

  it('can always be turned off, even with nothing left to read', async () => {
    serve(connected({ calendar: 'OFF', gmail: 'OFF' }), home({ available: false, enabled: true }));
    (setAgentProactive as jest.Mock).mockResolvedValue({ success: home({ available: false, enabled: false }) });
    await renderBlock();

    expect(switchDisabled()).toBe(false);
    expect(screen.queryByTestId('proactive-run')).toBeNull();
    await act(async () => {
      fireEvent(screen.getByTestId('proactive-switch'), 'valueChange', false);
    });

    expect(setAgentProactive).toHaveBeenCalledWith(false, expect.anything());
    await waitFor(() => expect(switchDisabled()).toBe(true));
  });

  it('runs once on "Run now", says it is looking, then says how it went', async () => {
    serve(connected(), home({ available: true, enabled: true }));
    let answer: (value: unknown) => void = () => {};
    (runAgentPass as jest.Mock).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await renderBlock();

    await press('proactive-run');
    expect(screen.getByTestId('proactive-running')).toHaveTextContent(
      'Looking through your mail and calendar. This can take a minute.',
    );
    await press('proactive-run');
    expect(runAgentPass).toHaveBeenCalledTimes(1);
    // Nothing else can be started while it runs.
    expect(switchDisabled()).toBe(true);
    expect(screen.getByTestId('connections-level-GMAIL-OFF')).toBeDisabled();

    // A note was posted, so the queue and the summary are read again: the server now says the same.
    const after = home({ available: true, enabled: true, lastRunAt: '2026-12-10T09:30:00Z', unread: true, updatesChatId: 'u1' }, 1);
    readHome.mockResolvedValue({ success: after });
    await act(async () => {
      answer({ success: { outcome: 'POSTED', home: after } });
    });

    await waitFor(() => expect(screen.getByTestId('proactive-outcome')).toHaveTextContent('The assistant left you a note.'));
    expect(screen.queryByTestId('proactive-running')).toBeNull();
    expect(screen.getByTestId('proactive-last-run')).toHaveTextContent(/^Last run: /);
    expect(store.getState().connections.home?.proactive.unread).toBe(true);
  });

  it.each([
    ['QUIET', 'Nothing new worth telling you.'],
    ['UNAVAILABLE', "The assistant couldn't check right now. Try again later."],
  ])('says how a %s run went', async (outcome, sentence) => {
    serve(connected(), home({ available: true, enabled: true }));
    (runAgentPass as jest.Mock).mockResolvedValue({ success: { outcome, home: home({ available: true, enabled: true }) } });
    await renderBlock();

    await press('proactive-run');

    await waitFor(() => expect(screen.getByTestId('proactive-outcome')).toHaveTextContent(sentence));
  });

  it('puts a run that failed in words', async () => {
    serve(connected(), home({ available: true, enabled: true }));
    (runAgentPass as jest.Mock).mockResolvedValue({ error: { errorKey: 'CONNECTION_NOT_CONNECTED' } });
    await renderBlock();

    await press('proactive-run');

    await waitFor(() => expect(notify.error).toHaveBeenCalledWith("Google isn't connected. Connect it first."));
    expect(screen.queryByTestId('proactive-outcome')).toBeNull();
  });

  it('opens the conversation its notes are kept in', async () => {
    serve(connected(), home({ available: true, enabled: true, updatesChatId: 'u1' }));
    await renderBlock();

    await press('proactive-open-updates');

    expect(openAgentPanelAt).toHaveBeenCalledWith({ chatId: 'u1' });
  });

  it('offers no way to its notes before there are any', async () => {
    serve(connected(), home({ available: true, enabled: true, updatesChatId: null }));

    await renderBlock();

    expect(screen.queryByTestId('proactive-open-updates')).toBeNull();
  });
});

describe('around the block', () => {
  it('says the state did not load, and reads it again on "Try again"', async () => {
    readConnections.mockResolvedValueOnce({ error: { message: 'down' } });
    await renderBlock();

    expect(screen.getByText("Your connected apps didn't load.")).toBeTruthy();
    await press('connections-retry');

    await waitFor(() => expect(screen.getByTestId('connections-account')).toBeTruthy());
    expect(readConnections).toHaveBeenCalledTimes(2);
  });

  it('says on the Second Brain screen that these are not the switches above', async () => {
    await renderBlock({ secondBrainNote: true });

    expect(
      screen.getByText('These are for the assistant in chat. The switches above still decide what Second Brain reads.'),
    ).toBeTruthy();
  });

  it('leaves that line out everywhere else', async () => {
    await renderBlock();

    expect(screen.queryByText(/The switches above still decide/)).toBeNull();
  });
});

/**
 * beFree, the finance ledger, is connected on the web: its consent screen returns to the web
 * address. The phone says how things stand and where to change them, and starts nothing.
 */
describe('beFree', () => {
  it('is not drawn for an account the server does not show it to', async () => {
    serve(connected());
    await renderBlock();

    expect(screen.queryByTestId('befree-app')).toBeNull();
    expect(screen.getByTestId('connections-privacy-notice')).not.toHaveTextContent(/finances/);
  });

  it('says it is connected on the web while nothing is connected, and offers no control', async () => {
    serve({ ...notConnected, befree: befree('OFF', { connected: false, granted: [], connectedAt: null }) });
    await renderBlock();

    expect(screen.getByTestId('befree-status')).toHaveTextContent(/Your finance ledger/);
    expect(screen.getByTestId('befree-on-web')).toHaveTextContent(/in Beyou on the web/);
    expect(screen.queryByTestId('connections-level-BEFREE')).toBeNull();
    expect(startBefreeConnection).not.toHaveBeenCalled();
  });

  it('says how far the assistant may go once connected, and that mail and finances reach the model', async () => {
    serve({ ...connected(), befree: befree('ACT') });
    await renderBlock();

    expect(screen.getByTestId('befree-status')).toHaveTextContent(/records changes after your OK/);
    expect(screen.getByTestId('befree-on-web')).toHaveTextContent(/change its level in Beyou on the web/);
    expect(screen.getByTestId('connections-privacy-notice')).toHaveTextContent(/your finances/);
    expect(setBefreeLevel).not.toHaveBeenCalled();
    expect(disconnectBefree).not.toHaveBeenCalled();
  });

  it('says to connect again on the web when beFree stopped taking the grant', async () => {
    serve({ ...connected(), befree: befree('READ', { needsReconnect: true }) });
    await renderBlock();

    expect(screen.getByTestId('befree-on-web')).toHaveTextContent(/Connect it again in Beyou on the web/);
  });

  it('is still shown on a server that cannot connect Google', async () => {
    serve({ ...notConnected, available: false, befree: befree('READ') });
    await renderBlock();

    expect(screen.getByTestId('connections-unavailable')).toBeTruthy();
    expect(screen.getByTestId('befree-status')).toHaveTextContent(/It changes nothing/);
  });
});

/**
 * Notion is connected on the web as well, for the same reason. The phone says how things
 * stand, names the workspace, and starts nothing.
 */
describe('Notion', () => {
  it('is not drawn for an account the server does not show it to', async () => {
    serve(connected());
    await renderBlock();

    expect(screen.queryByTestId('notion-app')).toBeNull();
    expect(screen.getByTestId('connections-privacy-notice')).not.toHaveTextContent(/Notion/);
  });

  it('says it is connected on the web while nothing is connected, and offers no control', async () => {
    serve({
      ...notConnected,
      notion: notion('OFF', { connected: false, workspace: null, granted: [], connectedAt: null }),
    });
    await renderBlock();

    expect(screen.getByTestId('notion-status')).toHaveTextContent(/Your pages, notes and databases/);
    expect(screen.getByTestId('notion-on-web')).toHaveTextContent(/in Beyou on the web/);
    expect(screen.queryByTestId('notion-workspace')).toBeNull();
    expect(screen.queryByTestId('connections-level-NOTION')).toBeNull();
    expect(startNotionConnection).not.toHaveBeenCalled();
  });

  it('names the workspace and says how far the assistant may go, and that pages reach the model', async () => {
    serve({ ...connected(), notion: notion('ACT') });
    await renderBlock();

    expect(screen.getByTestId('notion-status')).toHaveTextContent(/creates or edits them after your OK/);
    expect(screen.getByTestId('notion-workspace')).toHaveTextContent(/Connected to Ana's workspace\./);
    expect(screen.getByTestId('notion-on-web')).toHaveTextContent(/change its level in Beyou on the web/);
    expect(screen.getByTestId('connections-privacy-notice')).toHaveTextContent(/your Notion pages/);
    expect(screen.getByTestId('connections-privacy-notice')).not.toHaveTextContent(/finances/);
    expect(setNotionLevel).not.toHaveBeenCalled();
    expect(disconnectNotion).not.toHaveBeenCalled();
  });

  it('names finances and pages in the notice when beFree is connected too', async () => {
    serve({ ...connected(), befree: befree('READ'), notion: notion('READ') });
    await renderBlock();

    const notice = screen.getByTestId('connections-privacy-notice');
    expect(notice).toHaveTextContent(/your finances and your Notion pages/);
  });

  it('says to connect again on the web when Notion stopped taking the grant', async () => {
    serve({ ...connected(), notion: notion('READ', { needsReconnect: true }) });
    await renderBlock();

    expect(screen.getByTestId('notion-on-web')).toHaveTextContent(/Connect it again in Beyou on the web/);
  });

  it('is still shown on a server that cannot connect Google', async () => {
    serve({ ...notConnected, available: false, notion: notion('READ') });
    await renderBlock();

    expect(screen.getByTestId('connections-unavailable')).toBeTruthy();
    expect(screen.getByTestId('notion-status')).toHaveTextContent(/It changes nothing/);
    expect(screen.getByTestId('connections-privacy-notice')).toHaveTextContent(/your Notion pages/);
  });
});
