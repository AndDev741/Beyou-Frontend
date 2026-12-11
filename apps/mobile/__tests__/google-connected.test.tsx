/**
 * The screen Google's consent trip ends on: `beyou://google-connected?code=…&state=…`.
 *
 * What is pinned here is what cannot be seen by using it once. The ticket in `state` is good
 * for one call, so the screen must send it once however often it is mounted: React 19 runs
 * effects twice in strict mode, and the web page that hands the person back offers the link
 * twice. A person who said no at Google gets that said to them and no call at all. A refusal
 * by the server is shown in words, with a way out. And somebody who is signed out ends at
 * sign-in (the root layout's job) without this screen calling anything or falling over.
 *
 * Boundary mocked: the connections API, expo-router, notify and the assistant bus.
 */
const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockCanGoBack = true;
let mockParams: Record<string, string | string[]> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: mockBack, replace: mockReplace, canGoBack: () => mockCanGoBack }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('../src/notify', () => ({
  notify: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() },
}));
jest.mock('@beyou/api/connections/connectionsApi');
jest.mock('../src/ui/agent/agentPanelBus', () => ({ openAgentPanelAt: jest.fn() }));

import { StrictMode } from 'react';
import { Provider } from 'react-redux';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { completeGoogleConnection, getAgentHome, getApprovals } from '@beyou/api/connections/connectionsApi';
import { tutorialCompletedEnter } from '@beyou/state/user/perfilSlice';
import '../src/i18n';
import { notify } from '../src/notify';
import { makeStore } from '../src/store';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import { openAgentPanelAt } from '../src/ui/agent/agentPanelBus';
import { resetGoogleReturn } from '../src/connections/googleReturn';
import GoogleConnectedScreen from '../app/(app)/google-connected';
import { connected, home, queue } from './fixtures/connections';

const complete = completeGoogleConnection as jest.Mock;

let store: ReturnType<typeof makeStore>;

/** The session, as the auth slice records it after a sign-in or a refresh at boot. */
const signIn = () => store.dispatch({ type: 'auth/bootstrap/fulfilled', payload: { email: 'person@example.com' } });
const signOut = () => store.dispatch({ type: 'auth/bootstrap/rejected' });

const renderScreen = async ({ strict = false } = {}) => {
  const tree = (
    <Provider store={store}>
      <BeyouThemeProvider>
        <GoogleConnectedScreen />
      </BeyouThemeProvider>
    </Provider>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
};

beforeEach(() => {
  jest.clearAllMocks();
  resetGoogleReturn();
  mockCanGoBack = true;
  mockParams = { code: 'the-code', state: 'gconn.m.ticket-1' };
  store = makeStore();
  store.dispatch(tutorialCompletedEnter(true));
  signIn();
  complete.mockResolvedValue({ success: connected() });
  (getApprovals as jest.Mock).mockResolvedValue({ success: queue() });
  (getAgentHome as jest.Mock).mockResolvedValue({ success: home() });
});

describe('a trip that worked', () => {
  it('hands the code and the state to the server, then goes back with the assistant open', async () => {
    await renderScreen();

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith('the-code', 'gconn.m.ticket-1', expect.anything());
    // The new state is in the slice for every Connected apps block, and the assistant says so once.
    expect(store.getState().connections.connections?.google.account).toBe('person@gmail.com');
    expect(store.getState().connections.connectedNotice).toBe(true);
    expect(notify.success).toHaveBeenCalledWith('Google is connected.');
    expect(openAgentPanelAt).toHaveBeenCalledWith({});
    // The pass depends on what may be read now, so the home summary is asked for again.
    expect(getAgentHome).toHaveBeenCalled();
  });

  it('shows progress while the server answers', async () => {
    let answer: (value: unknown) => void = () => {};
    complete.mockReturnValue(new Promise((resolve) => (answer = resolve)));

    await renderScreen();

    expect(screen.getByText('Connecting Google…')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
    await act(async () => {
      answer({ success: connected() });
    });
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it('goes to the dashboard when there is no screen to go back to', async () => {
    mockCanGoBack = false;

    await renderScreen();

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('reads a parameter that arrived as a list', async () => {
    mockParams = { code: ['the-code', 'again'], state: ['gconn.m.ticket-1'] };

    await renderScreen();

    await waitFor(() => expect(complete).toHaveBeenCalledWith('the-code', 'gconn.m.ticket-1', expect.anything()));
  });
});

describe('one call per ticket', () => {
  it('calls once when React runs the effects twice', async () => {
    await renderScreen({ strict: true });

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('calls once when the same link opens the screen twice, and both end connected', async () => {
    const one = await renderScreen();
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    await one.unmount();

    // The second link: the ticket is spent, and asking again would answer "expired".
    await renderScreen();

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(2));
    expect(complete).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('google-connected-error')).toBeNull();
  });

  it('does not call again when the screen renders again', async () => {
    let answer: (value: unknown) => void = () => {};
    complete.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const view = await renderScreen();

    await view.rerender(
      <Provider store={store}>
        <BeyouThemeProvider>
          <GoogleConnectedScreen />
        </BeyouThemeProvider>
      </Provider>,
    );
    await act(async () => {
      answer({ success: connected() });
    });

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(complete).toHaveBeenCalledTimes(1);
  });
});

describe('a trip that did not connect', () => {
  it('says the person left Google, and calls nothing', async () => {
    mockParams = { error: 'access_denied', state: 'gconn.m.ticket-1' };

    await renderScreen();

    expect(screen.getByTestId('google-connected-denied')).toHaveTextContent(
      'You left Google before giving permission, so nothing was connected. Try again whenever you like.',
    );
    expect(screen.getByText("Google didn't connect.")).toBeTruthy();
    expect(complete).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it.each([
    ['CONNECTION_TICKET_INVALID', 'That connection attempt expired or began on another account. Start again from Connected apps.'],
    ['CONNECTION_OAUTH_FAILED', "Google didn't finish the connection. Try again."],
    ['CONNECTION_UNAVAILABLE', "Connecting Google isn't available right now."],
  ])('puts %s in words', async (errorKey, sentence) => {
    complete.mockResolvedValue({ error: { errorKey } });

    await renderScreen();

    await waitFor(() => expect(screen.getByTestId('google-connected-error')).toHaveTextContent(sentence));
    expect(mockBack).not.toHaveBeenCalled();
    expect(store.getState().connections.connections).toBeNull();
    expect(notify.success).not.toHaveBeenCalled();
    // The server judged this ticket. Sending it again would get the same answer.
    expect(screen.queryByTestId('google-connected-retry')).toBeNull();
  });

  it('never shows a key the locale files do not carry', async () => {
    complete.mockResolvedValue({ error: { errorKey: 'SOMETHING_NEW' } });

    await renderScreen();

    await waitFor(() => expect(screen.getByTestId('google-connected-error')).toBeTruthy());
    expect(screen.queryByText('SOMETHING_NEW')).toBeNull();
  });

  it('treats a link without its code as a failed connection', async () => {
    mockParams = { state: 'gconn.m.ticket-1' };

    await renderScreen();

    await waitFor(() =>
      expect(screen.getByTestId('google-connected-error')).toHaveTextContent(
        "Google didn't finish the connection. Try again.",
      ),
    );
    expect(complete).not.toHaveBeenCalled();
  });

  it('offers the same ticket again when the request never reached the server', async () => {
    complete.mockResolvedValueOnce({ error: { message: 'Network down' } });

    await renderScreen();
    await waitFor(() => expect(screen.getByTestId('google-connected-retry')).toBeTruthy());

    await act(async () => {
      fireEvent.press(screen.getByTestId('google-connected-retry'));
    });

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(complete).toHaveBeenCalledTimes(2);
    expect(complete).toHaveBeenLastCalledWith('the-code', 'gconn.m.ticket-1', expect.anything());
  });

  it('goes back on "Back"', async () => {
    mockParams = { error: 'access_denied' };
    await renderScreen();

    await act(async () => {
      fireEvent.press(screen.getByTestId('google-connected-back'));
    });

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(openAgentPanelAt).not.toHaveBeenCalled();
  });

  it('opens Connected apps in the assistant to start over', async () => {
    mockParams = { error: 'access_denied' };
    await renderScreen();

    await act(async () => {
      fireEvent.press(screen.getByTestId('google-connected-apps'));
    });

    expect(openAgentPanelAt).toHaveBeenCalledWith({ pane: 'apps' });
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('leaves the assistant out of it while onboarding runs', async () => {
    store.dispatch(tutorialCompletedEnter(false));
    mockParams = { error: 'access_denied' };

    await renderScreen();

    expect(screen.queryByTestId('google-connected-apps')).toBeNull();
    expect(screen.getByTestId('google-connected-back')).toBeTruthy();
  });
});

describe('somebody who is signed out', () => {
  it('calls nothing and says to sign in first', async () => {
    signOut();

    await renderScreen();

    expect(screen.getByTestId('google-connected-screen')).toBeTruthy();
    expect(complete).not.toHaveBeenCalled();
    expect(notify.info).toHaveBeenCalledWith('Sign in to Beyou first, then connect Google again.');
    expect(notify.info).toHaveBeenCalledTimes(1);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('waits for the session while it is still being restored', async () => {
    store = makeStore();

    await renderScreen();
    expect(complete).not.toHaveBeenCalled();

    await act(async () => {
      signIn();
    });

    await waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
  });
});
