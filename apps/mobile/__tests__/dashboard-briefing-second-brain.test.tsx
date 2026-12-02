/**
 * The way from the morning briefing to the Second Brain screen.
 *
 * The sheet only reports the press. The dashboard owns what happens: it closes the sheet
 * first, which is what records the briefing as seen, and then opens the screen. The order
 * matters on a phone, where the sheet is a native window of its own and would stay up over
 * a screen pushed under it.
 *
 * Boundary mocked: the briefing hook (so a briefing is up without a server), expo-router and
 * the @beyou/api HttpClient.
 */
jest.mock('react-native-toast-message', () => {
  const S = () => null;
  (S as unknown as { show: unknown }).show = jest.fn();
  (S as unknown as { hide: unknown }).hide = jest.fn();
  return { __esModule: true, default: S };
});

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn(), canGoBack: () => false }),
  useFocusEffect: () => {},
  useLocalSearchParams: () => ({}),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: { children: unknown }) => children,
  SafeAreaInsetsContext: require('react').createContext(null),
}));

const mockClose = jest.fn();
let mockBriefing: unknown = null;
jest.mock('../src/dashboard/useDailyBriefing', () => ({
  useDailyBriefing: () => ({
    briefing: mockBriefing,
    visible: true,
    close: mockClose,
    resolve: jest.fn(),
    pendingId: null,
  }),
}));

import { Provider } from 'react-redux';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { setHttpClient, setLogger } from '@beyou/api';
import type { DailyBriefing } from '@beyou/types/briefing/briefing';
import '../src/i18n';
import { makeStore } from '../src/store';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import AppHome from '../app/(app)/index';

const user = { name: 'Alice', xp: 100, level: 3, constance: 7, widgetsId: [], actualLevelXp: 0, nextLevelXp: 200 };

const briefing: DailyBriefing = {
  date: '2026-11-30',
  yesterday: {
    date: '2026-11-29',
    hadRoutine: true,
    complete: true,
    doneCount: 5,
    skippedCount: 0,
    xpEarned: 70,
    openItems: [],
    focusCycles: 0,
    moodLevel: null,
  },
  today: {
    scheduledItemCount: 5,
    scheduledToday: true,
    currentStreak: 4,
    bestStreak: 9,
    goalsApproaching: [],
    recovery: null,
    goalsAhead: [],
  },
  narrative: { status: 'READY', todayLines: ['A new week starts.'], yesterdayLines: [] },
  seenAt: null,
  secondBrain: { reviewWeekStart: '2026-11-23', drift: [] },
};

beforeEach(() => {
  jest.clearAllMocks();
  mockBriefing = briefing;
  const get = async (url: string) => {
    if (url === '/user') return { data: user };
    if (url === '/routine/today') return { data: null };
    return { data: [] };
  };
  const noop = async () => ({ data: null });
  setHttpClient({ get, post: noop, put: noop, patch: noop, delete: noop } as never);
  setLogger({ error: () => {} });
});

test('the briefing closes and the Second Brain screen opens, in that order', async () => {
  await act(async () => {
    await render(
      <Provider store={makeStore()}>
        <BeyouThemeProvider>
          <AppHome />
        </BeyouThemeProvider>
      </Provider>,
    );
  });
  await waitFor(() => expect(screen.getByTestId('briefing-second-brain-review')).toBeTruthy());

  await act(async () => {
    await fireEvent.press(screen.getByTestId('briefing-second-brain-open'));
  });

  expect(mockClose).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith('/second-brain');
  expect(mockClose.mock.invocationCallOrder[0]).toBeLessThan(mockPush.mock.invocationCallOrder[0]);
});
