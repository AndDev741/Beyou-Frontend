/**
 * The report, end to end on the phone's own transport.
 *
 * "Sua vida agora" answered with an error and no overview, and the overview was there on the
 * next visit. Two things were wrong and both are needed for the fix to hold:
 *
 *  - the request for an overview used the client's 20 second default while the server takes
 *    up to 90, so the phone gave up on a write that then succeeded;
 *  - the screen believed the failed request and showed its error.
 *
 * `second-brain-screen.test.tsx` covers the screen's half with the API mocked, and
 * `src/lib/nativeHttpClient.test.ts` the client's half alone. Here nothing between the
 * screen and `fetch` is mocked: the real `@beyou/api` calls go through `nativeHttpClient`,
 * so the error is the one the phone produces (status 0, no body) and the timeout is the one
 * the call passes.
 *
 * Boundary mocked: `fetch`, expo-router and notify.
 */
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
  useFocusEffect: (callback: () => void | (() => void)) => {
    require('react').useEffect(() => callback(), [callback]);
  },
}));
jest.mock('../src/notify', () => ({
  notify: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() },
}));

import { Provider } from 'react-redux';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { SECOND_BRAIN_INSIGHT_TIMEOUT_MS, setHttpClient, setLogger } from '@beyou/api';
import { tutorialCompletedEnter } from '@beyou/state/user/perfilSlice';
import type { SecondBrainInsight, SecondBrainOverview } from '@beyou/types/secondBrain/secondBrain';
import i18n from '../src/i18n';
import { __setBaseUrl, nativeHttpClient, setAccessToken } from '../src/lib/nativeHttpClient';
import { notify } from '../src/notify';
import { makeStore } from '../src/store';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import SecondBrainScreen from '../app/(app)/second-brain';

const BASE = 'http://test.local/api/v1';

const NO_OVERVIEW: SecondBrainInsight = { text: null, verdict: null, generatedAt: null, stale: true };
const WRITTEN: SecondBrainInsight = {
  text: 'You kept most of the week.',
  verdict: 'ON_COURSE',
  generatedAt: '2026-11-30T08:01:10Z',
  stale: false,
};

const page = (insight: SecondBrainInsight): SecondBrainOverview => ({
  insight,
  goalsAhead: [],
  routine: null,
  areas: [],
  // Five open questions, so the page asks for no refill and the only write is the overview.
  questions: ['a', 'b', 'c', 'd', 'e'].map((id) => ({
    id,
    kind: 'FOLLOW_UP',
    text: `Question ${id}`,
    status: 'OPEN',
    answer: null,
    createdAt: '2026-11-30T07:00:00Z',
    answeredAt: null,
  })),
  facts: [],
  sources: [
    { source: 'ROUTINES', enabled: true },
    { source: 'GOALS', enabled: true },
    { source: 'MOOD', enabled: true },
    { source: 'CALENDAR', enabled: false },
    { source: 'NOTEBOOK', enabled: false },
    { source: 'IDEAS', enabled: false },
  ],
  aiAvailable: true,
  memory: [],
  oldNote: [],
});

const answer = (data: unknown) => ({ ok: true, status: 200, headers: new Headers(), json: async () => data });

type Call = { method: string; path: string };

/**
 * The server as the phone saw it that morning. The page read answers at once with whatever
 * `stored` holds. The overview write is what each test decides.
 */
function serve(write: (signal: AbortSignal) => Promise<unknown>) {
  const state = { stored: NO_OVERVIEW, calls: [] as Call[] };
  global.fetch = jest.fn(async (url: string, init: { method: string; signal: AbortSignal }) => {
    const path = url.replace(BASE, '');
    state.calls.push({ method: init.method, path });
    if (init.method === 'GET' && path === '/second-brain') return answer(page(state.stored));
    if (init.method === 'POST' && path === '/second-brain/insight/refresh') return write(init.signal);
    throw new Error(`unexpected request ${init.method} ${path}`);
  }) as unknown as typeof fetch;
  return state;
}

const count = (calls: Call[], method: string, path: string) =>
  calls.filter((call) => call.method === method && call.path === path).length;

async function renderScreen() {
  const store = makeStore();
  store.dispatch(tutorialCompletedEnter(true));
  await act(async () => {
    await render(
      <Provider store={store}>
        <BeyouThemeProvider>
          <SecondBrainScreen />
        </BeyouThemeProvider>
      </Provider>,
    );
  });
  await waitFor(() => expect(screen.getByTestId('second-brain-overview-write')).toBeTruthy());
}

beforeEach(() => {
  jest.clearAllMocks();
  void i18n.changeLanguage('en');
  setAccessToken('jwt');
  __setBaseUrl(BASE);
  setHttpClient(nativeHttpClient);
  setLogger({ error: () => {} });
});

afterEach(() => {
  jest.useRealTimers();
});

/** The connection dropped mid-request. The server never noticed and finished the overview. */
test('a write that dies on the way while the server finishes shows the overview and no error', async () => {
  const server = serve(async () => {
    server.stored = WRITTEN;
    throw new TypeError('Network request failed');
  });
  await renderScreen();

  await act(async () => {
    await fireEvent.press(screen.getByTestId('second-brain-overview-write'));
  });

  await waitFor(() => expect(screen.getByText('You kept most of the week.')).toBeTruthy());
  expect(within(screen.getByTestId('second-brain-verdict')).getByText('On course')).toBeTruthy();
  expect(screen.queryByTestId('second-brain-overview-error')).toBeNull();
  expect(screen.queryByTestId('second-brain-overview-write')).toBeNull();
  expect(notify.error).not.toHaveBeenCalled();
  expect(count(server.calls, 'POST', '/second-brain/insight/refresh')).toBe(1);
  // The first read, and the one that found the overview.
  expect(count(server.calls, 'GET', '/second-brain')).toBe(2);
});

/**
 * The same morning with the clock in it. The server needs 70 seconds. The phone used to give
 * up at 20; now the call waits, and the answer that comes is shown like any other.
 */
test('a write the server takes 70 seconds over is waited for, well past the old 20', async () => {
  jest.useFakeTimers();
  let respond!: (value: unknown) => void;
  let aborted = false;
  const server = serve(
    (signal) =>
      new Promise((resolve, reject) => {
        respond = resolve;
        signal.addEventListener('abort', () => {
          aborted = true;
          reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
        });
      }),
  );
  await renderScreen();

  await act(async () => {
    await fireEvent.press(screen.getByTestId('second-brain-overview-write'));
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(70_000);
  });

  expect(aborted).toBe(false);
  expect(screen.getByTestId('second-brain-overview-writing')).toBeTruthy();
  expect(screen.queryByTestId('second-brain-overview-error')).toBeNull();

  await act(async () => {
    respond(answer(WRITTEN));
    await jest.advanceTimersByTimeAsync(0);
  });

  expect(screen.getByText('You kept most of the week.')).toBeTruthy();
  expect(screen.queryByTestId('second-brain-overview-error')).toBeNull();
  // The write answered, so there was nothing to check by reading the page again.
  expect(count(server.calls, 'GET', '/second-brain')).toBe(1);
});

/**
 * And when even the long wait runs out: the phone gives up at the call's own limit, the
 * server finishes a moment later, and the page read that follows the failure finds it.
 */
test('a write the phone finally gives up on is checked against the page before any error', async () => {
  jest.useFakeTimers();
  const server = serve(
    (signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          // The server was a second from done when the phone hung up.
          server.stored = WRITTEN;
          reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
        });
      }),
  );
  await renderScreen();

  await act(async () => {
    await fireEvent.press(screen.getByTestId('second-brain-overview-write'));
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(SECOND_BRAIN_INSIGHT_TIMEOUT_MS - 1);
  });
  expect(screen.getByTestId('second-brain-overview-writing')).toBeTruthy();
  expect(count(server.calls, 'GET', '/second-brain')).toBe(1);

  await act(async () => {
    await jest.advanceTimersByTimeAsync(1);
  });

  expect(screen.getByText('You kept most of the week.')).toBeTruthy();
  expect(screen.queryByTestId('second-brain-overview-error')).toBeNull();
  expect(notify.error).not.toHaveBeenCalled();
  expect(count(server.calls, 'GET', '/second-brain')).toBe(2);
});

/** The guard must not hide a write that did fail: nothing was written, and the screen says so. */
test('a write that fails with nothing written still says so', async () => {
  const server = serve(async () => {
    throw new TypeError('Network request failed');
  });
  await renderScreen();

  await act(async () => {
    await fireEvent.press(screen.getByTestId('second-brain-overview-write'));
  });

  await waitFor(() => expect(screen.getByTestId('second-brain-overview-error')).toBeTruthy());
  expect(screen.getByTestId('second-brain-overview-write')).toBeTruthy();
  expect(count(server.calls, 'GET', '/second-brain')).toBe(2);
});
