/**
 * Dashboard home integration (regression for the "nothing shows" bug): AppHome
 * must actually CALL useDashboardData so the fetched profile/routine hydrate the
 * shared slices and render. Boundary mocked = the @beyou/api HttpClient.
 */
jest.mock('react-native-toast-message', () => {
  const S = () => null;
  (S as unknown as { show: unknown }).show = jest.fn();
  (S as unknown as { hide: unknown }).hide = jest.fn();
  return { __esModule: true, default: S };
});

// Capture the focus callback so a test can simulate returning to the dashboard.
let mockFocusCb: (() => void) | undefined;
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => false }),
  useFocusEffect: (cb: () => void) => { mockFocusCb = cb; },
  // The dashboard reads `?briefing=1` — the configuration screen asking for today's
  // briefing back. No test here drives that, so an empty bag is the right default.
  useLocalSearchParams: () => ({}),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: { children: unknown }) => children,
  // The tutorial's Modal hosts toasts (a Modal is its own native window), and the
  // host reads the top inset off this context. Without it the mock is missing an
  // export the tree now uses, and useContext(undefined) throws.
  SafeAreaInsetsContext: require('react').createContext(null),
}));

import { Provider } from 'react-redux';
import { render, screen, waitFor, act } from '@testing-library/react-native';
import { setHttpClient, setLogger } from '@beyou/api';
import '../src/i18n';
import { makeStore } from '../src/store';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import AppHome from '../app/(app)/index';

const user = {
  name: 'Alice',
  xp: 100,
  level: 3,
  constance: 7,
  widgetsId: [],
  actualLevelXp: 0,
  nextLevelXp: 200,
};

beforeEach(() => {
  const get = async (url: string) => {
    if (url === '/user') return { data: user };
    if (url === '/routine/today') return { data: null };
    return { data: [] };
  };
  const noop = async () => ({ data: null });
  setHttpClient({ get, post: noop, put: noop, delete: noop } as never);
  setLogger({ error: () => {} });
});

describe('AppHome (dashboard)', () => {
  it('loads the profile and renders the greeting with the name', async () => {
    const store = makeStore();
    await render(
      <Provider store={store}>
        <BeyouThemeProvider>
          <AppHome />
        </BeyouThemeProvider>
      </Provider>,
    );

    await waitFor(() => expect(screen.getByTestId('dashboard-greeting').props.children).toContain('Alice'));
    expect(store.getState().perfil.username).toBe('Alice');

    // The streak is a pill; the level has a widget of its own and left the header.
    expect(screen.getByText(/^7 /)).toBeTruthy();
  });

  it('shows the intro modal when phase is intro', async () => {
    const store = makeStore();
    store.dispatch({ type: 'tutorial/setPhase', payload: 'intro' });
    await render(
      <Provider store={store}><BeyouThemeProvider><AppHome /></BeyouThemeProvider></Provider>,
    );
    await waitFor(() => expect(screen.getByTestId('onboarding-next')).toBeTruthy());
  });

  it("refetches today's routine when the dashboard regains focus", async () => {
    const get = jest.fn(async (url: string) => {
      if (url === '/user') return { data: user };
      if (url === '/routine/today') return { data: null };
      return { data: [] };
    });
    setHttpClient({ get, post: async () => ({ data: null }), put: async () => ({ data: null }), delete: async () => ({ data: null }) } as never);

    await render(
      <Provider store={makeStore()}>
        <BeyouThemeProvider>
          <AppHome />
        </BeyouThemeProvider>
      </Provider>,
    );

    const todayCalls = () => get.mock.calls.filter((c) => c[0] === '/routine/today').length;
    await waitFor(() => expect(todayCalls()).toBe(1)); // mount load
    const afterMount = todayCalls();

    // First focus is skipped (mount already loaded); the second simulates returning.
    await act(async () => { mockFocusCb?.(); });
    expect(todayCalls()).toBe(afterMount); // skipped
    await act(async () => { mockFocusCb?.(); });
    await waitFor(() => expect(todayCalls()).toBeGreaterThan(afterMount)); // refetched
  });

  /**
   * The dashboard is still the first screen after sign-in, and the assistant's sheet shows
   * nothing until it is opened. So the way into it, and what it is waiting for a yes or a no
   * on, are on the dashboard itself, right under the header.
   */
  it('shows the assistant and what waits for the person, once onboarding is over', async () => {
    const waiting = {
      id: 'a1', kind: 'CALENDAR_TASK', status: 'PENDING', title: 'Pay the rent', reason: null, origin: 'PASS',
      detail: { title: 'Pay the rent', date: '2026-12-12', time: null, note: null },
      createdAt: '2026-12-10T22:00:00Z', expiresAt: '2026-12-11T18:00:00Z', decidedAt: null, errorKey: null, link: null,
    };
    const get = jest.fn(async (url: string) => {
      if (url === '/user') return { data: { ...user, isTutorialCompleted: true } };
      if (url === '/routine/today') return { data: null };
      if (url === '/agent/approvals') return { data: { pending: [waiting], recent: [] } };
      if (url === '/agent/home') {
        return {
          data: {
            pendingApprovals: 1,
            proactive: { available: true, enabled: true, lastRunAt: null, updatesChatId: 'u1', unread: true },
          },
        };
      }
      return { data: [] };
    });
    const noop = async () => ({ data: null });
    setHttpClient({ get, post: noop, put: noop, delete: noop } as never);

    await render(
      <Provider store={makeStore()}>
        <BeyouThemeProvider>
          <AppHome />
        </BeyouThemeProvider>
      </Provider>,
    );

    await waitFor(() => expect(screen.getByTestId('approval-card-a1')).toBeTruthy());
    expect(screen.getByTestId('assistant-home-open')).toBeTruthy();
    expect(screen.getByTestId('approvals-title').props.children).toBe('Waiting for you (1)');
    expect(screen.getByTestId('assistant-home-note')).toBeTruthy();
    // Under the header and above the day's routine.
    const order = screen
      .getAllByTestId(/^(dashboard-greeting|assistant-home)$/)
      .map((item) => item.props.testID);
    expect(order).toEqual(['dashboard-greeting', 'assistant-home']);
  });

  it('keeps the assistant off the dashboard while onboarding runs', async () => {
    const get = jest.fn(async (url: string) => {
      if (url === '/user') return { data: user };
      if (url === '/routine/today') return { data: null };
      return { data: [] };
    });
    const noop = async () => ({ data: null });
    setHttpClient({ get, post: noop, put: noop, delete: noop } as never);

    await render(
      <Provider store={makeStore()}>
        <BeyouThemeProvider>
          <AppHome />
        </BeyouThemeProvider>
      </Provider>,
    );

    await waitFor(() => expect(screen.getByTestId('dashboard-greeting').props.children).toContain('Alice'));
    expect(screen.queryByTestId('assistant-home')).toBeNull();
    expect(get.mock.calls.some(([url]) => String(url).startsWith('/agent/'))).toBe(false);
  });

  /**
   * The bottom bar moved to the (app) layout so every authenticated screen has
   * it. This screen was its only host; leaving the mount behind would render
   * two bars stacked on the dashboard alone. The layout's own coverage lives in
   * `app-layout-chrome.test.tsx`.
   */
  it('no longer mounts its own bottom bar — the (app) layout owns it', async () => {
    await render(
      <Provider store={makeStore()}>
        <BeyouThemeProvider>
          <AppHome />
        </BeyouThemeProvider>
      </Provider>,
    );

    await waitFor(() => expect(screen.getByTestId('dashboard-screen')).toBeTruthy());
    expect(screen.queryByTestId('bottom-nav')).toBeNull();
  });
});
