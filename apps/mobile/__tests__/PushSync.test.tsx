/**
 * The component that keeps notifications true for whoever is signed in, and follows a tap.
 *
 * The rules: nothing at all on a build without push, a renewal once the account is known, and
 * a tap followed only for a signed-in account, once, even when it is the tap that started the
 * app and the session is not back yet.
 */
const mockBuilt = jest.fn(() => true);
jest.mock('../src/push/pushBuild', () => ({ isPushBuilt: () => mockBuilt() }));

const mockSync = jest.fn((_name: string) => Promise.resolve());
const mockRenew = jest.fn((_token: string) => Promise.resolve());
jest.mock('../src/push/assistantPush', () => ({
  syncAssistantPush: (name: string) => mockSync(name),
  renewAssistantPush: (token: string) => mockRenew(token),
}));

type Tap = { id: string; data: Record<string, unknown> };
let mockTapHandler: ((tap: Tap) => void) | null = null;
let mockTokenHandler: ((token: string) => void) | null = null;
const mockStopTaps = jest.fn();
const mockStopTokens = jest.fn();
const mockLaunchTap = jest.fn<Tap | null, []>(() => null);
const mockForeground = jest.fn();
jest.mock('../src/push/pushDevice', () => ({
  PUSH_KIND_NOTE: 'ASSISTANT_NOTE',
  PUSH_KIND_WAITING: 'APPROVALS_WAITING',
  onPushTap: (handler: (tap: Tap) => void) => {
    mockTapHandler = handler;
    return mockStopTaps;
  },
  onDeviceTokenChange: (handler: (token: string) => void) => {
    mockTokenHandler = handler;
    return mockStopTokens;
  },
  takeLaunchTap: () => mockLaunchTap(),
  showAssistantPushInForeground: () => mockForeground(),
}));

const mockOpenAt = jest.fn();
jest.mock('../src/ui/agent/agentPanelBus', () => ({
  openAgentPanelAt: (target: unknown) => mockOpenAt(target),
}));

import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import { render, act } from '@testing-library/react-native';
import '../src/i18n';
import i18n from 'i18next';
import PushSync from '../src/push/PushSync';

const auth = createSlice({
  name: 'auth',
  initialState: { status: 'loading' as 'loading' | 'authenticated' | 'unauthenticated' },
  reducers: { set: (state, action: { payload: 'loading' | 'authenticated' | 'unauthenticated' }) => { state.status = action.payload; } },
});

const mount = async (status: 'loading' | 'authenticated' | 'unauthenticated') => {
  const store = configureStore({ reducer: { auth: auth.reducer }, preloadedState: { auth: { status } } });
  let view: Awaited<ReturnType<typeof render>> | undefined;
  await act(async () => {
    // `render` is a promise in this version of the testing library.
    view = await render(
      <Provider store={store}>
        <PushSync />
      </Provider>,
    );
  });
  return { store, view: view as Awaited<ReturnType<typeof render>> };
};

const WAITING: Tap = { id: '0:1', data: { kind: 'APPROVALS_WAITING' } };

beforeEach(async () => {
  jest.clearAllMocks();
  mockTapHandler = null;
  mockTokenHandler = null;
  mockBuilt.mockReturnValue(true);
  mockLaunchTap.mockReturnValue(null);
  await i18n.changeLanguage('en');
});

it('does nothing at all on a build without notifications', async () => {
  mockBuilt.mockReturnValue(false);

  await mount('authenticated');

  expect(mockSync).not.toHaveBeenCalled();
  expect(mockForeground).not.toHaveBeenCalled();
  expect(mockTapHandler).toBeNull();
  expect(mockTokenHandler).toBeNull();
});

it('renews the registration once the account is known, not before', async () => {
  const { store } = await mount('loading');
  expect(mockSync).not.toHaveBeenCalled();

  await act(async () => {
    store.dispatch(auth.actions.set('authenticated'));
  });

  expect(mockSync).toHaveBeenCalledTimes(1);
  expect(mockSync).toHaveBeenCalledWith('Assistant');
});

it('stays quiet for somebody who is signed out', async () => {
  await mount('unauthenticated');

  expect(mockSync).not.toHaveBeenCalled();
});

it('renames the channel when the language changes', async () => {
  await mount('authenticated');

  await act(async () => {
    await i18n.changeLanguage('pt');
  });

  expect(mockSync).toHaveBeenLastCalledWith('Assistente');
});

it('follows a tap for a signed-in account', async () => {
  await mount('authenticated');

  await act(async () => {
    mockTapHandler?.(WAITING);
  });

  expect(mockOpenAt).toHaveBeenCalledWith({ pane: 'waiting' });
});

it('keeps the tap that started the app until the session is back', async () => {
  mockLaunchTap.mockReturnValue(WAITING);
  const { store } = await mount('loading');
  expect(mockOpenAt).not.toHaveBeenCalled();

  await act(async () => {
    store.dispatch(auth.actions.set('authenticated'));
  });

  expect(mockOpenAt).toHaveBeenCalledTimes(1);
  expect(mockOpenAt).toHaveBeenCalledWith({ pane: 'waiting' });
});

it('follows one tap once when the listener and the launch read both see it', async () => {
  mockLaunchTap.mockReturnValue(WAITING);
  await mount('authenticated');

  await act(async () => {
    mockTapHandler?.(WAITING);
  });

  expect(mockOpenAt).toHaveBeenCalledTimes(1);
});

it('opens nothing for somebody who ends up signed out', async () => {
  mockLaunchTap.mockReturnValue(WAITING);
  const { store } = await mount('loading');

  await act(async () => {
    store.dispatch(auth.actions.set('unauthenticated'));
  });

  expect(mockOpenAt).not.toHaveBeenCalled();
});

it('registers a replaced token only for a signed-in account', async () => {
  const { store } = await mount('loading');

  await act(async () => {
    mockTokenHandler?.('token-2');
  });
  expect(mockRenew).not.toHaveBeenCalled();

  await act(async () => {
    store.dispatch(auth.actions.set('authenticated'));
  });
  await act(async () => {
    mockTokenHandler?.('token-3');
  });

  expect(mockRenew).toHaveBeenCalledTimes(1);
  expect(mockRenew).toHaveBeenCalledWith('token-3');
});

it('shows the assistant\'s notifications with the app in front, and stops listening on unmount', async () => {
  const { view } = await mount('authenticated');
  expect(mockForeground).toHaveBeenCalledTimes(1);

  await act(async () => {
    await view.unmount();
  });

  expect(mockStopTaps).toHaveBeenCalledTimes(1);
  expect(mockStopTokens).toHaveBeenCalledTimes(1);
});
