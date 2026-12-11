/**
 * Second Brain on the phone. The cases are the web page's (`SecondBrain.test.tsx`), because
 * the rules are the same: one read draws every block, the question list is topped up at most
 * once per visit, the first overview is only written when asked for and an old one is
 * rewritten once, an answer becomes a profile line or a draft for the assistant, and a
 * source that is off says so in the blocks it feeds.
 *
 * Two things are the phone's own and are pinned here too: the refill stamp lives in memory
 * (there is no sessionStorage), and coming back to a screen that stayed mounted counts as a
 * visit, since the web would have opened the page again.
 *
 * The coaching blocks (what the person is drifting from, the week in review, the patterns of
 * eight weeks, the email switch and the way out of the AI side) follow the same rules as the
 * web page too. The reported phone bug is pinned under "the overview": a write that fails
 * while the server went on and wrote the overview shows the overview and no error. Its other
 * half, the client honouring a long timeout, is in `src/lib/nativeHttpClient.test.ts`.
 *
 * Boundary mocked: the Second Brain calls of `@beyou/api`, expo-router, notify and the
 * assistant bus.
 */
const mockPush = jest.fn();
/** The last focus callback the screen registered, `useAutoRefresh`'s. Calling it again is a return to the screen. */
let mockFocus: (() => void | (() => void)) | null = null;
/** Every focus callback the screen registered, and what each handed back to run on blur. */
const mockFocusAll = new Set<() => void | (() => void)>();
const mockBlurAll = new Map<() => void | (() => void), () => void>();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
  // Arrival is the effect, as the other screen tests stub it.
  useFocusEffect: (callback: () => void | (() => void)) => {
    mockFocus = callback;
    require('react').useEffect(() => {
      mockFocusAll.add(callback);
      const blur = callback();
      if (typeof blur === 'function') mockBlurAll.set(callback, blur);
      return () => {
        mockFocusAll.delete(callback);
        mockBlurAll.delete(callback);
        if (typeof blur === 'function') blur();
      };
    }, [callback]);
  },
}));
jest.mock('../src/notify', () => ({
  notify: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() },
}));
// Not a wholesale mock: the rest of the package (the logger, the http client) stays real.
jest.mock('@beyou/api', () => ({
  ...jest.requireActual('@beyou/api'),
  getSecondBrain: jest.fn(),
  setSecondBrainSource: jest.fn(),
  createSecondBrainFact: jest.fn(),
  editSecondBrainFact: jest.fn(),
  deleteSecondBrainFact: jest.fn(),
  refillSecondBrainQuestions: jest.fn(),
  answerSecondBrainQuestion: jest.fn(),
  skipSecondBrainQuestion: jest.fn(),
  refreshSecondBrainInsight: jest.fn(),
  editSecondBrainNote: jest.fn(),
  deleteSecondBrainNote: jest.fn(),
  keepSecondBrainOldNoteLine: jest.fn(),
  discardSecondBrainOldNoteLine: jest.fn(),
  deleteSecondBrainOldNote: jest.fn(),
  writeSecondBrainReview: jest.fn(),
  getSecondBrainReviews: jest.fn(),
  markSecondBrainReviewSeen: jest.fn(),
  setSecondBrainReviewIntention: jest.fn(),
  turnOffSecondBrainAi: jest.fn(),
  updateNotificationPreferences: jest.fn(),
}));
jest.mock('../src/ui/agent/agentPanelBus', () => ({ openAgentPanelWithDraft: jest.fn() }));
// The Connected apps block under the source switches reads these.
jest.mock('@beyou/api/connections/connectionsApi');

import { StrictMode } from 'react';
import { Alert, StyleSheet } from 'react-native';
import { Provider } from 'react-redux';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react-native';
import {
  answerSecondBrainQuestion,
  createSecondBrainFact,
  deleteSecondBrainFact,
  deleteSecondBrainNote,
  deleteSecondBrainOldNote,
  discardSecondBrainOldNoteLine,
  editSecondBrainFact,
  editSecondBrainNote,
  getSecondBrain,
  getSecondBrainReviews,
  keepSecondBrainOldNoteLine,
  markSecondBrainReviewSeen,
  refillSecondBrainQuestions,
  refreshSecondBrainInsight,
  setSecondBrainReviewIntention,
  setSecondBrainSource,
  skipSecondBrainQuestion,
  turnOffSecondBrainAi,
  updateNotificationPreferences,
  writeSecondBrainReview,
} from '@beyou/api';
import { getAgentHome, getApprovals, getConnections } from '@beyou/api/connections/connectionsApi';
import { refreshSecondBrain } from '@beyou/state';
import { tutorialCompletedEnter } from '@beyou/state/user/perfilSlice';
import {
  SECOND_BRAIN_FACT_LIMIT,
  SECOND_BRAIN_REVIEWS_LIMIT,
  SECOND_BRAIN_SOURCES,
  type SecondBrainDriftItem,
  type SecondBrainFact,
  type SecondBrainInsight,
  type SecondBrainMemoryGroup,
  type SecondBrainNote,
  type SecondBrainOverview,
  type SecondBrainPattern,
  type SecondBrainQuestion,
  type SecondBrainReviewDay,
  type SecondBrainSource,
  type SecondBrainWeekPoint,
  type SecondBrainWeeklyReview,
} from '@beyou/types/secondBrain/secondBrain';
import i18n from '../src/i18n';
import { notify } from '../src/notify';
import { makeStore } from '../src/store';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import { openAgentPanelWithDraft } from '../src/ui/agent/agentPanelBus';
import { useSecondBrain } from '../src/secondBrain/useSecondBrain';
import SecondBrainScreen from '../app/(app)/second-brain';
import { connected, home, notConnected, queue } from './fixtures/connections';

const mocked = {
  get: getSecondBrain as jest.Mock,
  setSource: setSecondBrainSource as jest.Mock,
  createFact: createSecondBrainFact as jest.Mock,
  editFact: editSecondBrainFact as jest.Mock,
  deleteFact: deleteSecondBrainFact as jest.Mock,
  refill: refillSecondBrainQuestions as jest.Mock,
  answer: answerSecondBrainQuestion as jest.Mock,
  skip: skipSecondBrainQuestion as jest.Mock,
  write: refreshSecondBrainInsight as jest.Mock,
  handOver: openAgentPanelWithDraft as jest.Mock,
  toastError: notify.error as jest.Mock,
  toastSuccess: notify.success as jest.Mock,
  writeReview: writeSecondBrainReview as jest.Mock,
  reviews: getSecondBrainReviews as jest.Mock,
  seen: markSecondBrainReviewSeen as jest.Mock,
  intention: setSecondBrainReviewIntention as jest.Mock,
  aiOff: turnOffSecondBrainAi as jest.Mock,
  preferences: updateNotificationPreferences as jest.Mock,
  editNote: editSecondBrainNote as jest.Mock,
  deleteNote: deleteSecondBrainNote as jest.Mock,
  keepLine: keepSecondBrainOldNoteLine as jest.Mock,
  discardLine: discardSecondBrainOldNoteLine as jest.Mock,
  clearOldNote: deleteSecondBrainOldNote as jest.Mock,
};

const question = (id: string, kind: SecondBrainQuestion['kind'], text: string): SecondBrainQuestion => ({
  id,
  kind,
  text,
  status: 'OPEN',
  answer: null,
  createdAt: '2026-11-13T09:00:00Z',
  answeredAt: null,
});

const fact = (
  id: string,
  kind: SecondBrainFact['kind'],
  text: string,
  origin: SecondBrainFact['origin'] = 'USER',
): SecondBrainFact => ({
  id,
  kind,
  text,
  origin,
  createdAt: '2026-11-13T09:00:00Z',
  updatedAt: '2026-11-13T09:00:00Z',
});

const NO_OVERVIEW: SecondBrainInsight = { text: null, verdict: null, generatedAt: null, stale: true };

const overview = (patch: Partial<SecondBrainOverview> = {}): SecondBrainOverview => ({
  insight: { text: 'You kept most of the week.', verdict: 'ON_COURSE', generatedAt: '2026-11-13T08:00:00Z', stale: false },
  goalsAhead: [
    {
      id: 'goal-1',
      name: 'Visa interview',
      iconId: 'lucide:plane',
      currentValue: 3,
      targetValue: 10,
      unit: 'sessions',
      endDate: '2026-12-01',
      daysRemaining: 18,
      percentComplete: 30,
      remainingValue: 7,
      requiredPerDay: 0.4,
      expectedPercent: 55,
      pace: 'BEHIND',
    },
  ],
  routine: {
    thisWeekPercent: 72,
    previousWeekPercent: 64,
    slipping: [{ name: 'Read', asked: 5, checked: 1, skipped: 3 }],
    steady: [{ name: 'Gym', asked: 3, checked: 3, skipped: 0 }],
  },
  areas: [
    { categoryId: 'c1', name: 'Health', iconId: null, asked: 12, checked: 10, percent: 83 },
    { categoryId: 'c2', name: 'Study', iconId: null, asked: 10, checked: 3, percent: 30 },
  ],
  questions: [question('q1', 'PROFILE_OBJECTIVES', 'What do you want out of this year?')],
  facts: [fact('f1', 'LIKE', 'Cooking on Sundays')],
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
  ...patch,
});

const note = (
  id: string,
  text: string,
  origin: SecondBrainNote['origin'] = 'ANSWER',
  subjectName = 'Gym',
): SecondBrainNote => ({
  id,
  text,
  origin,
  subjectName,
  createdAt: '2026-11-21T10:00:00Z',
  updatedAt: '2026-11-21T10:00:00Z',
});

/**
 * A category with its own note, a habit, and the notes of a habit deleted since, which moved
 * to the category and show as their own subject; then the group of routines and the rest.
 * The same fixture as the web page's test.
 */
const memory = (): SecondBrainMemoryGroup[] => [
  {
    categoryId: 'c1',
    categoryName: 'Health',
    categoryIconId: null,
    subjects: [
      {
        type: 'CATEGORY',
        id: 'c1',
        name: 'Health',
        iconId: null,
        formerType: null,
        notes: [note('n1', "Health is the year's priority", 'ASSISTANT', 'Health')],
      },
      {
        type: 'HABIT',
        id: 'h1',
        name: 'Gym',
        iconId: null,
        formerType: null,
        notes: [note('n2', 'Wants more energy for work'), note('n3', 'Rain is what stops it')],
      },
      {
        type: 'CATEGORY',
        id: 'c1',
        name: 'Swimming',
        iconId: null,
        formerType: 'HABIT',
        notes: [note('n4', 'Stopped when the pool closed', 'ANSWER', 'Swimming')],
      },
    ],
  },
  {
    categoryId: null,
    categoryName: null,
    categoryIconId: null,
    subjects: [
      {
        type: 'ROUTINE',
        id: 'r1',
        name: 'Morning',
        iconId: null,
        formerType: null,
        notes: [note('n5', 'Built around the school run', 'USER', 'Morning')],
      },
    ],
  },
];

const withSource = (source: SecondBrainSource, enabled: boolean) =>
  overview().sources.map((item) => (item.source === source ? { ...item, enabled } : item));

const day = (date: string, asked: number, checked: number, skipped = 0): SecondBrainReviewDay => ({
  date,
  asked,
  checked,
  skipped,
});

/**
 * The week of Monday 23 November 2026, closed: 21 of the 27 things left after three skips, up
 * from 64% the week before. The same shape the server sends, every part filled in.
 */
const review = (patch: Partial<SecondBrainWeeklyReview> = {}): SecondBrainWeeklyReview => ({
  id: 'rev-1',
  weekStart: '2026-11-23',
  weekEnd: '2026-11-29',
  routine: {
    asked: 30,
    checked: 21,
    skipped: 3,
    percent: 78,
    previousPercent: 64,
    days: [
      day('2026-11-23', 5, 4),
      day('2026-11-24', 5, 5),
      day('2026-11-25', 5, 2, 1),
      day('2026-11-26', 5, 3),
      day('2026-11-27', 5, 4),
      day('2026-11-28', 3, 3),
      // Everything that came up on Sunday was skipped, so there was nothing left to do.
      day('2026-11-29', 2, 0, 2),
    ],
    slipping: [{ name: 'Read', asked: 5, checked: 1, skipped: 3 }],
    steady: [{ name: 'Gym', asked: 3, checked: 3, skipped: 0 }],
    recovered: ['Stretch'],
    newlySlipping: ['Journal'],
  },
  goals: {
    completed: [{ name: 'Passport' }],
    moved: [{ name: 'Visa interview', unit: 'sessions', from: 3, to: 5, target: 10 }],
    behind: [{ name: 'Savings', daysRemaining: 4 }],
  },
  areas: [
    { categoryId: 'c2', name: 'Study', iconId: null, percent: 30, previousPercent: 55 },
    // Level with the week before, so it is not news.
    { categoryId: 'c1', name: 'Health', iconId: null, percent: 83, previousPercent: 83 },
  ],
  mood: { average: 3.6, previousAverage: 3.1, daysLogged: 5 },
  text: 'A steadier week than the last.',
  intention: null,
  previousIntention: 'Read before bed',
  seenAt: null,
  createdAt: '2026-11-30T07:00:00Z',
  ...patch,
});

/** The week before, already read, with what was wanted from the week after it. */
const olderReview = (): SecondBrainWeeklyReview =>
  review({
    id: 'rev-0',
    weekStart: '2026-11-16',
    weekEnd: '2026-11-22',
    text: 'The week before.',
    intention: 'Read before bed',
    previousIntention: null,
    seenAt: '2026-11-23T08:00:00Z',
  });

/** Two weeks back, and never opened. */
const oldestReview = (): SecondBrainWeeklyReview =>
  review({
    id: 'rev-00',
    weekStart: '2026-11-09',
    weekEnd: '2026-11-15',
    text: 'Two weeks back.',
    intention: null,
    previousIntention: null,
    seenAt: null,
  });

/** Eight closed weeks, oldest first. The first one asked nothing. */
const weeks = (): SecondBrainWeekPoint[] => [
  { weekStart: '2026-10-05', percent: null },
  { weekStart: '2026-10-12', percent: 40 },
  { weekStart: '2026-10-19', percent: 55 },
  { weekStart: '2026-10-26', percent: 50 },
  { weekStart: '2026-11-02', percent: 62 },
  { weekStart: '2026-11-09', percent: 70 },
  { weekStart: '2026-11-16', percent: 64 },
  { weekStart: '2026-11-23', percent: 78 },
];

const pattern = (patch: Partial<SecondBrainPattern> & Pick<SecondBrainPattern, 'kind'>): SecondBrainPattern => ({
  subjectType: 'HABIT',
  subjectId: 'h1',
  name: 'Read',
  weekday: null,
  asked: null,
  missed: null,
  skipped: null,
  fromPercent: null,
  toPercent: null,
  weeks: null,
  ...patch,
});

const patterns = (): SecondBrainPattern[] => [
  pattern({ kind: 'WEEKDAY_MISS', weekday: 1, asked: 6, missed: 5 }),
  pattern({ kind: 'LONG_STEADY', subjectId: 'h2', name: 'Gym', weeks: 6 }),
  pattern({ kind: 'MOOD_LINK', subjectType: null, subjectId: null, name: null, fromPercent: 40, toPercent: 80 }),
];

const drifting = (patch: Partial<SecondBrainDriftItem> & Pick<SecondBrainDriftItem, 'kind'>): SecondBrainDriftItem => ({
  subjectType: null,
  subjectId: null,
  name: null,
  asked: null,
  checked: null,
  daysRemaining: null,
  days: null,
  ...patch,
});

const drift = (): SecondBrainDriftItem[] => [
  // An ampersand and an apostrophe: escaped, they would reach the assistant as entities.
  drifting({ kind: 'HABIT_SLIPPING', subjectType: 'HABIT', subjectId: 'h1', name: "Read & don't scroll", asked: 5, checked: 1 }),
  drifting({ kind: 'GOAL_BEHIND', subjectType: 'GOAL', subjectId: 'goal-1', name: 'Visa interview', daysRemaining: 4 }),
  drifting({ kind: 'GONE_QUIET', days: 3 }),
];

const mockLoad = (value: SecondBrainOverview) => {
  mocked.get.mockResolvedValue({ success: value });
  mocked.refill.mockResolvedValue({ success: value.questions });
};

/**
 * `strict` runs every effect twice, as development React does. The page fires two requests
 * by itself, and rendered plainly a version that asked the model twice would pass.
 */
async function renderScreen({ tutorialDone = true, strict = false } = {}) {
  const store = makeStore();
  store.dispatch(tutorialCompletedEnter(tutorialDone));
  const tree = (
    <Provider store={store}>
      <BeyouThemeProvider>
        <SecondBrainScreen />
      </BeyouThemeProvider>
    </Provider>
  );
  let view!: Awaited<ReturnType<typeof render>>;
  await act(async () => {
    view = await render(strict ? <StrictMode>{tree}</StrictMode> : tree);
  });
  return view;
}

async function press(testID: string) {
  await act(async () => {
    await fireEvent.press(screen.getByTestId(testID));
  });
}

async function type(testID: string, text: string) {
  await act(async () => {
    await fireEvent.changeText(screen.getByTestId(testID), text);
  });
}

/** Back on the screen after another one was on top of it. */
async function comeBack() {
  await act(async () => {
    for (const focus of [...mockFocusAll]) {
      const blur = focus();
      if (typeof blur === 'function') mockBlurAll.set(focus, blur);
    }
  });
}

/** Another screen was pushed on top: this one stays mounted and is no longer in view. */
async function goUnder() {
  await act(async () => {
    for (const blur of [...mockBlurAll.values()]) blur();
  });
}

const switchOf = (source: SecondBrainSource) => screen.getByTestId(`second-brain-source-${source}`);
const HIDDEN = { includeHiddenElements: true };
const emailSwitch = () => screen.getByTestId('second-brain-email-alerts');
const isDisabled = (testID: string) => screen.getByTestId(testID).props.accessibilityState.disabled;
/** What a screen reader says for each bar of a chart, in the order drawn. */
const barLabels = (chart: string) =>
  within(screen.getByTestId(chart))
    .getAllByTestId('second-brain-bar')
    .map((bar) => bar.props.accessibilityLabel);

// The refill stamp and the review write stamp live in the module, so they outlast a test like
// they outlast the screen. Each test starts two hours after the last one, where neither stamp
// holds anything back.
const realNow = Date.now.bind(Date);
let hoursAhead = 0;
let clock: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  void i18n.changeLanguage('en');
  mockFocus = null;
  hoursAhead += 2;
  clock = jest.spyOn(Date, 'now').mockImplementation(() => realNow() + hoursAhead * 3_600_000);
  // The three calls the weekly review makes with nobody pressing anything. `clearAllMocks`
  // keeps what an earlier test told a mock to answer, so each test starts from these.
  mocked.writeReview.mockReset().mockResolvedValue({ success: null });
  mocked.reviews.mockReset().mockResolvedValue({ success: [] });
  mocked.seen.mockReset().mockResolvedValue({ success: true });
  // What the Connected apps block reads as it mounts.
  (getConnections as jest.Mock).mockReset().mockResolvedValue({ success: notConnected });
  (getApprovals as jest.Mock).mockReset().mockResolvedValue({ success: queue() });
  (getAgentHome as jest.Mock).mockReset().mockResolvedValue({ success: home() });
});

afterEach(() => {
  clock.mockRestore();
});

describe('SecondBrainScreen', () => {
  it('draws every block from one read', async () => {
    mockLoad(overview());
    await renderScreen();

    expect(screen.getByText('You kept most of the week.')).toBeTruthy();
    const goal = screen.getByTestId('second-brain-goal');
    expect(within(goal).getByText('Visa interview')).toBeTruthy();
    expect(within(goal).getByText('18 days left')).toBeTruthy();
    expect(within(goal).getByText('3 of 10 sessions')).toBeTruthy();
    // The fixture goal needs 0.4 a day, so the sentence is the weekly one.
    expect(within(goal).getByText('Behind pace. 2.6 sessions a week still gets you there.')).toBeTruthy();
    // The tick is drawn for the eye only (the sentence above says it), so it is hidden from readers.
    expect(within(goal).getByTestId('second-brain-goal-expected', HIDDEN).props.style.left).toBe('55%');
    expect(screen.getByText('72%')).toBeTruthy();
    expect(screen.getByText('8 points above the week before')).toBeTruthy();
    expect(within(screen.getByTestId('second-brain-slipping')).getByText('Read')).toBeTruthy();
    expect(within(screen.getByTestId('second-brain-steady')).getByText('Gym')).toBeTruthy();
    // A habit skipped again and again says so, in the person's language; one done every time shows no skip count.
    expect(within(screen.getByTestId('second-brain-slipping')).getByText('1 of 5 times')).toBeTruthy();
    expect(within(screen.getByTestId('second-brain-slipping')).getByText('3 skipped')).toBeTruthy();
    expect(within(screen.getByTestId('second-brain-steady')).queryByTestId('second-brain-item-skipped')).toBeNull();
    expect(screen.getByText('What do you want out of this year?')).toBeTruthy();
    expect(screen.getByText('Cooking on Sundays')).toBeTruthy();
    for (const source of SECOND_BRAIN_SOURCES) expect(switchOf(source)).toBeTruthy();
    expect(screen.getByText('Your diary text is never read, on any setting.')).toBeTruthy();

    expect(mocked.get).toHaveBeenCalledTimes(1);
  });

  /**
   * The overview, what the person is drifting from, and then the questions: the block that
   * needs the person does not sit under screens of reading. The week that closed and what
   * eight weeks show come after it. The same order as the web page on a narrow screen.
   */
  it('puts the blocks in the order the web page has on a narrow screen', async () => {
    mockLoad(overview({ oldNote: ['Has two kids.'], drift: drift(), review: review(), weeks: weeks(), patterns: patterns() }));
    await renderScreen();

    const order = screen
      .getAllByTestId(
        /^second-brain-(overview|drift|review|patterns|questions|goals|routine|areas|profile|old-note|memory|sources)$/,
      )
      .map((block) => block.props.testID);
    expect(order).toEqual([
      'second-brain-overview',
      'second-brain-drift',
      'second-brain-questions',
      'second-brain-review',
      'second-brain-patterns',
      'second-brain-goals',
      'second-brain-routine',
      'second-brain-areas',
      'second-brain-profile',
      'second-brain-old-note',
      'second-brain-memory',
      'second-brain-sources',
    ]);
  });

  it('names only the two ends of the ranking', async () => {
    mockLoad(
      overview({
        areas: [
          { categoryId: 'c1', name: 'Health', iconId: null, asked: 12, checked: 10, percent: 83 },
          { categoryId: 'c3', name: 'Home', iconId: null, asked: 8, checked: 4, percent: 50 },
          { categoryId: 'c2', name: 'Study', iconId: null, asked: 10, checked: 3, percent: 30 },
        ],
      }),
    );
    await renderScreen();

    const areas = screen.getAllByTestId('second-brain-area');
    expect(within(areas[0]).getByText('Strongest')).toBeTruthy();
    expect(within(areas[2]).getByText('Weakest')).toBeTruthy();
    expect(within(areas[1]).queryByText('Strongest')).toBeNull();
    expect(within(areas[1]).queryByText('Weakest')).toBeNull();
  });

  describe('the question refill', () => {
    it('asks for more questions once per visit, not once per effect run', async () => {
      mockLoad(overview());
      await renderScreen({ strict: true });

      await waitFor(() => expect(mocked.refill).toHaveBeenCalledTimes(1));
    });

    it('leaves a full question list alone', async () => {
      const five = ['a', 'b', 'c', 'd', 'e'].map((id) => question(id, 'FOLLOW_UP', `Question ${id}`));
      mockLoad(overview({ questions: five }));
      await renderScreen();

      expect(screen.getByText('Question a')).toBeTruthy();
      expect(mocked.refill).not.toHaveBeenCalled();
    });

    /** The stamp is kept in memory for this: the route may end in a model call. */
    it('does not ask again when the person walks out and back in within the hour', async () => {
      mockLoad(overview());
      const first = await renderScreen();
      await waitFor(() => expect(mocked.refill).toHaveBeenCalledTimes(1));
      await act(async () => {
        await first.unmount();
      });

      await renderScreen();

      expect(mocked.get).toHaveBeenCalledTimes(2);
      expect(screen.getByText('What do you want out of this year?')).toBeTruthy();
      expect(mocked.refill).toHaveBeenCalledTimes(1);
    });

    it('asks when the list is empty and shows what comes back', async () => {
      mocked.get.mockResolvedValue({ success: overview({ questions: [] }) });
      mocked.refill.mockResolvedValueOnce({ success: [] });
      await renderScreen();

      expect(mocked.refill).toHaveBeenCalledTimes(1);
      expect(screen.getByText('No questions right now. New ones show up as your week moves.')).toBeTruthy();

      mocked.refill.mockResolvedValueOnce({ success: [question('q7', 'FOLLOW_UP', 'What got in the way of reading?')] });
      await press('second-brain-questions-empty-action');

      expect(screen.getByText('What got in the way of reading?')).toBeTruthy();
      expect(mocked.refill).toHaveBeenCalledTimes(2);
    });
  });

  describe('the overview', () => {
    it('shows the verdict as a label', async () => {
      mockLoad(overview());
      await renderScreen();

      expect(within(screen.getByTestId('second-brain-verdict')).getByText('On course')).toBeTruthy();
    });

    it('draws no label for a verdict it does not know', async () => {
      mockLoad(
        overview({
          insight: { text: 'Something new.', verdict: 'AHEAD' as never, generatedAt: '2026-11-13T08:00:00Z', stale: false },
        }),
      );
      await renderScreen();

      expect(screen.getByText('Something new.')).toBeTruthy();
      expect(screen.queryByTestId('second-brain-verdict')).toBeNull();
    });

    /**
     * Opening the screen sends nothing to the AI provider. The first overview is something
     * the person asks for, from a button that sits beside the notice saying where the text goes.
     */
    it('waits to be asked for the first overview, and says where it will be written', async () => {
      mockLoad(overview({ insight: NO_OVERVIEW }));
      mocked.write.mockResolvedValue({
        success: { text: 'A first read.', verdict: 'TOO_EARLY', generatedAt: '2026-11-13T09:00:00Z', stale: false },
      });
      await renderScreen({ strict: true });

      expect(
        within(screen.getByTestId('second-brain-privacy-notice')).getByText(/written by an external AI provider/),
      ).toBeTruthy();
      expect(mocked.write).not.toHaveBeenCalled();

      await press('second-brain-overview-write');

      expect(screen.getByText('A first read.')).toBeTruthy();
      expect(mocked.write).toHaveBeenCalledTimes(1);
      expect(within(screen.getByTestId('second-brain-verdict')).getByText('Too early to tell')).toBeTruthy();
      // Once it is in use the notice has done its job and is not repeated over every overview.
      expect(screen.queryByTestId('second-brain-privacy-notice')).toBeNull();
    });

    /**
     * The screen exists to say where the person stands today. An overview the server calls
     * stale (written before the account's current day) is rewritten on the visit, with nobody
     * pressing anything.
     */
    it("rewrites yesterday's overview on the first visit of the day, once", async () => {
      mockLoad(
        overview({
          insight: { text: 'Old read.', verdict: 'ON_COURSE', generatedAt: '2026-11-01T09:00:00Z', stale: true },
        }),
      );
      mocked.write.mockResolvedValue({
        success: { text: 'You are drifting.', verdict: 'DRIFTING', generatedAt: '2026-11-13T09:00:00Z', stale: false },
      });
      await renderScreen({ strict: true });

      await waitFor(() => expect(screen.getByText('You are drifting.')).toBeTruthy());
      expect(mocked.write).toHaveBeenCalledTimes(1);
      expect(within(screen.getByTestId('second-brain-verdict')).getByText('Drifting')).toBeTruthy();
      expect(screen.queryByText('Old read.')).toBeNull();
    });

    it("leaves today's overview alone, so a second visit costs no model call", async () => {
      mockLoad(overview());
      await renderScreen();

      expect(screen.getByText('You kept most of the week.')).toBeTruthy();
      expect(mocked.write).not.toHaveBeenCalled();
      expect(screen.queryByTestId('second-brain-privacy-notice')).toBeNull();
    });

    it('hides the old verdict and shows a placeholder while a new overview is written', async () => {
      mockLoad(overview());
      let finish!: (value: unknown) => void;
      mocked.write.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      await renderScreen();

      await press('second-brain-overview-refresh');

      expect(screen.getByTestId('second-brain-overview-writing')).toBeTruthy();
      expect(screen.queryByTestId('second-brain-verdict')).toBeNull();
      expect(screen.queryByText('You kept most of the week.')).toBeNull();

      await act(async () => {
        finish({ success: { text: 'A second read.', verdict: 'DRIFTING', generatedAt: '2026-11-13T10:00:00Z', stale: false } });
      });

      expect(screen.getByText('A second read.')).toBeTruthy();
      expect(within(screen.getByTestId('second-brain-verdict')).getByText('Drifting')).toBeTruthy();
    });

    /**
     * Today's overview was already on screen, so the page read again after the failure finds
     * a fresh overview whatever happened. It is the same one (written at the same moment),
     * which proves nothing about the rewrite, and the error stays.
     */
    it('says so in the block when a rewrite fails, and keeps what was there', async () => {
      mockLoad(overview());
      mocked.write.mockResolvedValue({ error: { message: 'The model timed out' } });
      await renderScreen();

      await press('second-brain-overview-refresh');

      expect(screen.getByTestId('second-brain-overview-error')).toHaveTextContent('The model timed out');
      expect(screen.getByText('You kept most of the week.')).toBeTruthy();
      expect(mocked.toastError).not.toHaveBeenCalled();
      expect(mocked.get).toHaveBeenCalledTimes(2);
    });

    /**
     * The report from the phone: "Sua vida agora" answered with an error and no overview, and
     * the overview was there on the next visit. The request had died (the client gave up, or
     * the connection dropped) while the server went on and wrote it. So a failed write reads
     * the page again before it says anything, and an overview found there is shown.
     */
    describe('when the request fails and the overview was written anyway', () => {
      it('shows the overview and no error', async () => {
        mockLoad(overview({ insight: NO_OVERVIEW }));
        mocked.write.mockResolvedValue({ error: { message: 'Request timed out after 100000ms' } });
        await renderScreen();
        // What the page read finds from now on: the overview the dead request was for.
        let land!: (value: unknown) => void;
        mocked.get.mockReturnValueOnce(new Promise((resolve) => (land = resolve)));

        await press('second-brain-overview-write');

        // The placeholder stays up while the page is read again, and nothing has been said yet.
        expect(mocked.get).toHaveBeenCalledTimes(2);
        expect(screen.getByTestId('second-brain-overview-writing')).toBeTruthy();
        expect(screen.queryByTestId('second-brain-overview-error')).toBeNull();

        await act(async () => {
          land({ success: overview() });
        });

        expect(screen.getByText('You kept most of the week.')).toBeTruthy();
        expect(within(screen.getByTestId('second-brain-verdict')).getByText('On course')).toBeTruthy();
        expect(screen.queryByTestId('second-brain-overview-error')).toBeNull();
        expect(screen.queryByTestId('second-brain-overview-writing')).toBeNull();
        expect(screen.queryByTestId('second-brain-overview-write')).toBeNull();
        expect(mocked.toastError).not.toHaveBeenCalled();
        expect(mocked.write).toHaveBeenCalledTimes(1);
      });

      it("does the same for the day's automatic rewrite", async () => {
        const yesterday = { text: 'Old read.', verdict: 'ON_COURSE', generatedAt: '2026-11-12T09:00:00Z', stale: true } as const;
        mockLoad(overview());
        mocked.get.mockResolvedValueOnce({ success: overview({ insight: yesterday }) });
        mocked.write.mockResolvedValue({ error: { message: 'Network request failed' } });
        await renderScreen();

        await waitFor(() => expect(screen.getByText('You kept most of the week.')).toBeTruthy());
        expect(screen.queryByText('Old read.')).toBeNull();
        expect(screen.queryByTestId('second-brain-overview-error')).toBeNull();
        expect(mocked.write).toHaveBeenCalledTimes(1);
        expect(mocked.get).toHaveBeenCalledTimes(2);
      });

      it('says the write failed when the page read again has no overview either', async () => {
        mockLoad(overview({ insight: NO_OVERVIEW }));
        mocked.write.mockResolvedValue({ error: { message: 'The model timed out' } });
        await renderScreen();

        await press('second-brain-overview-write');

        expect(screen.getByTestId('second-brain-overview-error')).toHaveTextContent('The model timed out');
        // Nothing was written, so the button is still the way to ask.
        expect(screen.getByTestId('second-brain-overview-write')).toBeTruthy();
        expect(mocked.get).toHaveBeenCalledTimes(2);
      });

      it('says the write failed when the page cannot be read again, and says it once', async () => {
        mockLoad(overview({ insight: NO_OVERVIEW }));
        mocked.write.mockResolvedValue({ error: { message: 'Network request failed' } });
        await renderScreen();
        mocked.get.mockResolvedValue({ error: { message: 'offline' } });

        await press('second-brain-overview-write');

        expect(screen.getByTestId('second-brain-overview-error')).toHaveTextContent('Network request failed');
        // The second read was the screen's own idea, so its failure is not a second message.
        expect(mocked.toastError).not.toHaveBeenCalled();
        expect(screen.queryByTestId('second-brain-error')).toBeNull();
      });

      /**
       * The usual order on a phone: the connection drops, the server finishes a minute
       * later, and the person comes back to a screen still showing the error.
       */
      it('drops the error on a later visit that finds the overview', async () => {
        mockLoad(overview({ insight: NO_OVERVIEW }));
        mocked.write.mockResolvedValue({ error: { message: 'Network request failed' } });
        await renderScreen();
        await press('second-brain-overview-write');
        expect(screen.getByTestId('second-brain-overview-error')).toBeTruthy();

        mocked.get.mockResolvedValue({ success: overview() });
        await comeBack();

        expect(screen.getByText('You kept most of the week.')).toBeTruthy();
        expect(screen.queryByTestId('second-brain-overview-error')).toBeNull();
        expect(mocked.write).toHaveBeenCalledTimes(1);
      });
    });

    it('says the AI is off instead of offering a button that cannot work', async () => {
      mockLoad(overview({ aiAvailable: false, insight: NO_OVERVIEW }));
      await renderScreen();

      expect(screen.getByText('The AI is switched off on this server, so this part stays empty.')).toBeTruthy();
      expect(screen.queryByTestId('second-brain-overview-write')).toBeNull();
      expect(screen.queryByTestId('second-brain-privacy-notice')).toBeNull();
      expect(mocked.write).not.toHaveBeenCalled();
    });

    it('offers no rewrite of an existing overview while the AI is off, and makes no call', async () => {
      mockLoad(
        overview({
          aiAvailable: false,
          insight: { text: 'Old read.', verdict: 'ON_COURSE', generatedAt: '2026-11-01T09:00:00Z', stale: true },
        }),
      );
      await renderScreen();

      expect(screen.getByText('Old read.')).toBeTruthy();
      expect(screen.queryByTestId('second-brain-overview-refresh')).toBeNull();
      expect(mocked.write).not.toHaveBeenCalled();
    });
  });

  describe('the questions', () => {
    it('turns a profile answer into a line of the profile', async () => {
      mockLoad(overview());
      const learned = fact('f2', 'OBJECTIVE', 'Pass the visa interview', 'ANSWER');
      mocked.answer.mockResolvedValue({
        success: {
          question: { ...overview().questions[0], status: 'ANSWERED', answer: 'Pass the visa interview' },
          learned: [learned],
          notes: [],
        },
      });
      await renderScreen();

      await type('second-brain-answer-input', '  Pass the visa interview  ');
      await press('second-brain-answer-send');

      expect(mocked.answer).toHaveBeenCalledWith('q1', 'Pass the visa interview', expect.anything());
      const result = screen.getByTestId('second-brain-answer-result');
      expect(within(result).getByText('Saved to your profile')).toBeTruthy();
      expect(within(result).getByText('Pass the visa interview')).toBeTruthy();
      // A profile answer is the fact itself, so there is nothing for the assistant to act on.
      expect(screen.queryByTestId('second-brain-act')).toBeNull();
      const objectives = screen.getByTestId('second-brain-facts-OBJECTIVE');
      expect(within(objectives).getByText('Pass the visa interview')).toBeTruthy();
      expect(within(objectives).getByText('From an answer')).toBeTruthy();
    });

    it('does not send an answer that is only spaces', async () => {
      mockLoad(overview());
      await renderScreen();

      await type('second-brain-answer-input', '   ');
      await press('second-brain-answer-send');

      expect(mocked.answer).not.toHaveBeenCalled();
    });

    it('offers a check-in answer to the assistant as a draft', async () => {
      const checkIn = question('q9', 'CHECK_IN', 'How is your day going?');
      mockLoad(overview({ questions: [checkIn] }));
      // An ampersand and an apostrophe: escaped, they would reach the assistant as entities.
      const said = "Skipped the gym & didn't read";
      mocked.answer.mockResolvedValue({
        success: { question: { ...checkIn, status: 'ANSWERED', answer: said }, learned: [], notes: [] },
      });
      await renderScreen();

      await type('second-brain-answer-input', said);
      await press('second-brain-answer-send');

      expect(screen.getByText('Noted. Nothing new for your profile in that one.')).toBeTruthy();
      await press('second-brain-act');

      expect(mocked.handOver).toHaveBeenCalledTimes(1);
      expect(mocked.handOver).toHaveBeenCalledWith(
        `You asked: "How is your day going?"\nMy answer: ${said}\n\nDo what this calls for in my routines, habits and tasks.`,
      );
    });

    /** The assistant opens for nobody while onboarding runs, so the button would open nothing. */
    it('does not offer the hand-off while onboarding is still running', async () => {
      const checkIn = question('q9', 'CHECK_IN', 'How is your day going?');
      mockLoad(overview({ questions: [checkIn] }));
      mocked.answer.mockResolvedValue({
        success: { question: { ...checkIn, status: 'ANSWERED', answer: 'Fine' }, learned: [], notes: [] },
      });
      await renderScreen({ tutorialDone: false });

      await type('second-brain-answer-input', 'Fine');
      await press('second-brain-answer-send');

      expect(screen.getByTestId('second-brain-answer-result')).toBeTruthy();
      expect(screen.queryByTestId('second-brain-act')).toBeNull();
    });

    /**
     * A question about drift is tied to the habit or goal it asks about, so the answer leaves
     * a note there. It is also the answer most likely to end in something to change ("the
     * gym closed"), so the assistant is offered, with the note already shown as kept.
     */
    it('offers a drift answer to the assistant after it is saved', async () => {
      const asked = question('q8', 'DRIFT', 'You did "Read" once in the last five times. What changed?');
      mockLoad(overview({ questions: [asked] }));
      mocked.answer.mockResolvedValue({
        success: {
          question: { ...asked, status: 'ANSWERED', answer: 'The evenings got busy' },
          learned: [],
          notes: [note('n9', 'The evenings got busy', 'ANSWER', 'Read')],
        },
      });
      await renderScreen();

      expect(within(screen.getByTestId('second-brain-question')).getByText('Drifting')).toBeTruthy();
      // Nothing is offered before there is an answer to hand over.
      expect(screen.queryByTestId('second-brain-act')).toBeNull();

      await type('second-brain-answer-input', 'The evenings got busy');
      await press('second-brain-answer-send');

      expect(within(screen.getByTestId('second-brain-answer-notes')).getByText('Added to what Beyou remembers')).toBeTruthy();
      await press('second-brain-act');

      expect(mocked.handOver).toHaveBeenCalledTimes(1);
      expect(mocked.handOver).toHaveBeenCalledWith(
        'You asked: "You did "Read" once in the last five times. What changed?"\nMy answer: The evenings got busy\n\nDo what this calls for in my routines, habits and tasks.',
      );
    });

    it('drops a skipped question from the list', async () => {
      const two = [question('q1', 'FOLLOW_UP', 'First?'), question('q2', 'FOLLOW_UP', 'Second?')];
      mockLoad(overview({ questions: two }));
      mocked.skip.mockResolvedValue({ success: { ...two[0], status: 'SKIPPED' } });
      await renderScreen();

      expect(screen.getByText('First?')).toBeTruthy();
      await press('second-brain-question-skip');

      expect(mocked.skip).toHaveBeenCalledWith('q1', expect.anything());
      expect(screen.getByText('Second?')).toBeTruthy();
      expect(screen.queryByText('First?')).toBeNull();
      // One question left, so there is nothing to page through.
      expect(screen.queryByTestId('second-brain-question-count')).toBeNull();
    });

    it('shows one question at a time and keeps what was typed for each', async () => {
      const two = [question('q1', 'FOLLOW_UP', 'First?'), question('q2', 'CHECK_IN', 'Second?')];
      mockLoad(overview({ questions: two }));
      await renderScreen();

      expect(screen.getByTestId('second-brain-question-count')).toHaveTextContent('1 of 2');
      expect(screen.queryByText('Second?')).toBeNull();
      expect(screen.getByTestId('second-brain-question-previous').props.accessibilityState.disabled).toBe(true);

      await type('second-brain-answer-input', 'Half an answer');
      await press('second-brain-question-next');

      expect(screen.getByText('Second?')).toBeTruthy();
      expect(screen.queryByText('First?')).toBeNull();
      expect(screen.getByTestId('second-brain-question-count')).toHaveTextContent('2 of 2');
      expect(screen.getByTestId('second-brain-answer-input').props.value).toBe('');
      expect(screen.getByTestId('second-brain-question-next').props.accessibilityState.disabled).toBe(true);

      await press('second-brain-question-previous');

      expect(screen.getByTestId('second-brain-answer-input').props.value).toBe('Half an answer');
    });

    it('keeps the question and says why when the answer cannot be saved', async () => {
      mockLoad(overview());
      mocked.answer.mockResolvedValue({ error: { message: 'Too many requests' } });
      await renderScreen();

      await type('second-brain-answer-input', 'Pass the visa interview');
      await press('second-brain-answer-send');

      expect(mocked.toastError).toHaveBeenCalledWith('Too many requests');
      expect(screen.queryByTestId('second-brain-answer-result')).toBeNull();
      expect(screen.getByTestId('second-brain-answer-input').props.value).toBe('Pass the visa interview');
    });
  });

  describe('the sources', () => {
    it('reads the page again after a source changes, since a source feeds other blocks', async () => {
      mockLoad(overview());
      let finish!: (value: unknown) => void;
      mocked.setSource.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      await renderScreen();
      expect(switchOf('CALENDAR').props.value).toBe(false);

      await act(async () => {
        await fireEvent(switchOf('CALENDAR'), 'valueChange', true);
      });

      expect(mocked.setSource).toHaveBeenCalledWith('CALENDAR', true, expect.anything());
      // While it saves, the switch shows where it is going and all six wait.
      expect(switchOf('CALENDAR').props.value).toBe(true);
      for (const source of SECOND_BRAIN_SOURCES) expect(switchOf(source).props.disabled).toBe(true);

      mocked.get.mockResolvedValue({ success: overview({ sources: withSource('CALENDAR', true) }) });
      await act(async () => {
        finish({ success: withSource('CALENDAR', true) });
      });

      await waitFor(() => expect(mocked.get).toHaveBeenCalledTimes(2));
      expect(switchOf('CALENDAR').props.value).toBe(true);
      for (const source of SECOND_BRAIN_SOURCES) expect(switchOf(source).props.disabled).toBe(false);
    });

    it('puts the switch back and says why when the change is refused', async () => {
      mockLoad(overview());
      mocked.setSource.mockResolvedValue({ error: { message: 'Not now' } });
      await renderScreen();

      await act(async () => {
        await fireEvent(switchOf('MOOD'), 'valueChange', false);
      });

      expect(mocked.toastError).toHaveBeenCalledWith('Not now');
      expect(switchOf('MOOD').props.value).toBe(true);
      expect(mocked.get).toHaveBeenCalledTimes(1);
    });

    /**
     * The email switch is a notification preference like the others, saved through that
     * call, and the screen shows what the server kept. Nothing else on the screen depends on
     * it, so the page is not read again.
     */
    it('saves the email switch as a notification preference and shows what the server kept', async () => {
      mockLoad(overview());
      let finish!: (value: unknown) => void;
      mocked.preferences.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      await renderScreen();

      // Off until asked for, and it says exactly what is mailed.
      expect(emailSwitch().props.value).toBe(false);
      expect(emailSwitch().props.accessibilityLabel).toBe('Emails from Second Brain');
      expect(
        screen.getByText("The week's closing on Monday and a question when you drift, sent to your account's address."),
      ).toBeTruthy();

      await act(async () => {
        await fireEvent(emailSwitch(), 'valueChange', true);
      });

      expect(mocked.preferences).toHaveBeenCalledTimes(1);
      expect(mocked.preferences).toHaveBeenCalledWith({ secondBrainEmail: true });
      // While it saves, the switch shows where it is going and waits.
      expect(emailSwitch().props.value).toBe(true);
      expect(emailSwitch().props.disabled).toBe(true);

      await act(async () => {
        finish({ data: { engagementEmail: true, secondBrainEmail: true } });
      });

      expect(emailSwitch().props.value).toBe(true);
      expect(emailSwitch().props.disabled).toBe(false);
      expect(mocked.get).toHaveBeenCalledTimes(1);
    });

    it('shows the email switch on for an account that asked for the emails', async () => {
      mockLoad(overview({ emailAlerts: true }));
      await renderScreen();

      expect(emailSwitch().props.value).toBe(true);
    });

    it('puts the email switch back and says why when the save fails', async () => {
      mockLoad(overview());
      mocked.preferences.mockResolvedValue({ error: { message: 'Not now' } });
      await renderScreen();

      await act(async () => {
        await fireEvent(emailSwitch(), 'valueChange', true);
      });

      expect(mocked.toastError).toHaveBeenCalledWith('Not now');
      expect(emailSwitch().props.value).toBe(false);
      expect(emailSwitch().props.disabled).toBe(false);
    });

    describe('turning the AI off', () => {
      it('is only offered while an overview exists', async () => {
        mockLoad(overview({ insight: NO_OVERVIEW }));
        await renderScreen();

        expect(screen.queryByTestId('second-brain-ai-off')).toBeNull();
        // The email switch does not depend on the AI side.
        expect(emailSwitch()).toBeTruthy();
      });

      /** It deletes the overview, so it asks first and says what stops and what stays. */
      it('asks first, then takes the overview away and offers a first one again', async () => {
        mockLoad(overview());
        mocked.aiOff.mockResolvedValue({ success: true });
        await renderScreen();

        await press('second-brain-ai-off');

        const dialog = screen.getByTestId('second-brain-ai-off-dialog');
        expect(within(dialog).getByText('Turn the AI off on this page?')).toBeTruthy();
        expect(within(dialog).getByText(/The overview is deleted/)).toBeTruthy();
        expect(mocked.aiOff).not.toHaveBeenCalled();

        // What the server answers once the AI side is off.
        mocked.get.mockResolvedValue({ success: overview({ insight: NO_OVERVIEW }) });
        await press('second-brain-ai-off-confirm');

        expect(mocked.aiOff).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId('second-brain-ai-off-dialog')).toBeNull();
        expect(screen.queryByText('You kept most of the week.')).toBeNull();
        expect(screen.getByTestId('second-brain-overview-write')).toBeTruthy();
        expect(screen.getByTestId('second-brain-privacy-notice')).toBeTruthy();
        expect(mocked.toastSuccess).toHaveBeenCalledWith('The AI is off on this page.');
        // Nothing is left to turn off.
        expect(screen.queryByTestId('second-brain-ai-off')).toBeNull();
        // Drift questions and the review's "due" both depend on it, so the page is read again.
        await waitFor(() => expect(mocked.get).toHaveBeenCalledTimes(2));
        expect(mocked.write).not.toHaveBeenCalled();
      });

      it('changes nothing when the person backs out', async () => {
        mockLoad(overview());
        await renderScreen();

        await press('second-brain-ai-off');
        await press('second-brain-ai-off-cancel');

        expect(screen.queryByTestId('second-brain-ai-off-dialog')).toBeNull();
        expect(mocked.aiOff).not.toHaveBeenCalled();
        expect(screen.getByText('You kept most of the week.')).toBeTruthy();
      });

      it('keeps the question open and says why when it cannot be turned off', async () => {
        mockLoad(overview());
        mocked.aiOff.mockResolvedValue({ error: { message: 'Not now' } });
        await renderScreen();

        await press('second-brain-ai-off');
        await press('second-brain-ai-off-confirm');

        expect(mocked.toastError).toHaveBeenCalledWith('Not now');
        expect(screen.getByTestId('second-brain-ai-off-dialog')).toBeTruthy();
        expect(screen.getByText('You kept most of the week.')).toBeTruthy();
        expect(mocked.toastSuccess).not.toHaveBeenCalled();
      });
    });

    it('says a block is switched off rather than showing it empty', async () => {
      mockLoad(overview({ routine: null, areas: [], sources: withSource('ROUTINES', false) }));
      await renderScreen();

      const off = 'This is switched off in your sources.';
      expect(within(screen.getByTestId('second-brain-routine')).getByText(off)).toBeTruthy();
      expect(within(screen.getByTestId('second-brain-areas')).getByText(off)).toBeTruthy();
      expect(within(screen.getByTestId('second-brain-goals')).queryByText(off)).toBeNull();
    });

    it('says the goals are switched off, which is not the same as having none', async () => {
      mockLoad(overview({ goalsAhead: [], sources: withSource('GOALS', false) }));
      await renderScreen();

      const goals = screen.getByTestId('second-brain-goals');
      expect(within(goals).getByText('This is switched off in your sources.')).toBeTruthy();
      expect(within(goals).queryByText('No open goal has a date coming up.')).toBeNull();
    });
  });

  describe('the routines and the goals', () => {
    it('says there are not enough days yet instead of drawing an empty ring', async () => {
      mockLoad(
        overview({ routine: { thisWeekPercent: null, previousWeekPercent: null, slipping: [], steady: [] } }),
      );
      await renderScreen();

      const routine = screen.getByTestId('second-brain-routine');
      expect(within(routine).getByText('Not enough days yet. Check in for a week and this fills in.')).toBeTruthy();
      expect(screen.queryByTestId('second-brain-slipping')).toBeNull();
    });

    it('compares the week with the one before in either direction', async () => {
      mockLoad(
        overview({ routine: { thisWeekPercent: 50, previousWeekPercent: 64, slipping: [], steady: [] } }),
      );
      await renderScreen();

      expect(
        within(screen.getByTestId('second-brain-routine-delta')).getByText('14 points below the week before'),
      ).toBeTruthy();
      expect(screen.getByText('Nothing slipped this week.')).toBeTruthy();
      expect(screen.getByText('No item was done every time it came up.')).toBeTruthy();
    });

    it('opens the goals screen from the block', async () => {
      mockLoad(overview());
      await renderScreen();

      await press('second-brain-goals-link');

      expect(mockPush).toHaveBeenCalledWith('/goals');
    });
  });

  describe('the profile', () => {
    it('adds, edits and removes a profile line', async () => {
      mockLoad(overview());
      mocked.createFact.mockResolvedValue({ success: fact('f3', 'ABOUT', 'Two kids') });
      mocked.editFact.mockResolvedValue({ success: fact('f3', 'ABOUT', 'Two kids and a dog') });
      mocked.deleteFact.mockResolvedValue({ success: true });
      await renderScreen();
      expect(screen.getByTestId('second-brain-fact-count')).toHaveTextContent(`1/${SECOND_BRAIN_FACT_LIMIT}`);

      await press('second-brain-fact-add-ABOUT');
      await type('second-brain-fact-input', '  Two kids ');
      await press('second-brain-fact-save');

      expect(mocked.createFact).toHaveBeenCalledWith({ kind: 'ABOUT', text: 'Two kids' }, expect.anything());
      const about = screen.getByTestId('second-brain-facts-ABOUT');
      expect(within(within(about).getByTestId('second-brain-fact')).getByText('Two kids')).toBeTruthy();
      expect(screen.queryByTestId('second-brain-fact-form')).toBeNull();
      expect(screen.getByTestId('second-brain-fact-count')).toHaveTextContent(`2/${SECOND_BRAIN_FACT_LIMIT}`);

      await press('second-brain-fact-edit-f3');
      expect(screen.getByTestId('second-brain-fact-input').props.value).toBe('Two kids');
      await type('second-brain-fact-input', 'Two kids and a dog');
      await press('second-brain-fact-save');

      expect(mocked.editFact).toHaveBeenCalledWith('f3', { kind: 'ABOUT', text: 'Two kids and a dog' }, expect.anything());
      expect(within(within(about).getByTestId('second-brain-fact')).getByText('Two kids and a dog')).toBeTruthy();

      await press('second-brain-fact-delete-f3');

      expect(mocked.deleteFact).toHaveBeenCalledWith('f3', expect.anything());
      expect(screen.queryByText('Two kids and a dog')).toBeNull();
      expect(within(about).getByText('Nothing here yet.')).toBeTruthy();
    });

    it('leaves the line as it was when the edit is cancelled', async () => {
      mockLoad(overview());
      await renderScreen();

      await press('second-brain-fact-edit-f1');
      await type('second-brain-fact-input', 'Something else');
      await press('second-brain-fact-cancel');

      expect(screen.getByText('Cooking on Sundays')).toBeTruthy();
      expect(mocked.editFact).not.toHaveBeenCalled();
    });

    it('stops offering new lines once the profile is full, and says why', async () => {
      const lines = Array.from({ length: SECOND_BRAIN_FACT_LIMIT }, (_, index) => fact(`f${index}`, 'ABOUT', `Line ${index}`));
      mockLoad(overview({ facts: lines }));
      await renderScreen();

      expect(screen.getByTestId('second-brain-fact-count')).toHaveTextContent(
        `${SECOND_BRAIN_FACT_LIMIT}/${SECOND_BRAIN_FACT_LIMIT}`,
      );
      expect(screen.getByTestId('second-brain-fact-limit')).toHaveTextContent(
        'Your profile is full at 20 lines. Remove one to add another.',
      );
      expect(screen.queryByTestId('second-brain-fact-add-ABOUT')).toBeNull();
      expect(screen.queryByTestId('second-brain-fact-add-OBJECTIVE')).toBeNull();
    });
  });

  describe('loading and coming back', () => {
    it('offers a way back when the page cannot load', async () => {
      mocked.get.mockResolvedValue({ error: { message: 'boom' } });
      await renderScreen();

      const failure = screen.getByTestId('second-brain-error');
      expect(within(failure).getByText("We couldn't load your Second Brain.")).toBeTruthy();
      expect(within(failure).getByText('boom')).toBeTruthy();
      expect(screen.queryByTestId('second-brain-overview')).toBeNull();

      mockLoad(overview());
      await press('second-brain-retry');

      expect(screen.getByText('You kept most of the week.')).toBeTruthy();
      expect(screen.queryByTestId('second-brain-error')).toBeNull();
    });

    it('shows the shape of the page while the first read is in flight', async () => {
      let finish!: (value: unknown) => void;
      mocked.get.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      mocked.refill.mockResolvedValue({ success: [] });
      await renderScreen();

      expect(screen.getByTestId('second-brain-skeleton')).toBeTruthy();

      await act(async () => {
        finish({ success: overview() });
      });

      expect(screen.queryByTestId('second-brain-skeleton')).toBeNull();
      expect(screen.getByTestId('second-brain-overview')).toBeTruthy();
    });

    /**
     * The web opens the page again on every navigation. The phone keeps the screen mounted
     * under whatever was pushed on top, so the return is where the day's first visit lands.
     */
    it('counts coming back to the screen as a visit', async () => {
      const yesterday = { text: 'Old read.', verdict: 'ON_COURSE', generatedAt: '2026-11-12T09:00:00Z', stale: true } as const;
      const today = { text: 'Today.', verdict: 'ON_COURSE', generatedAt: '2026-11-13T09:00:00Z', stale: false } as const;
      mockLoad(overview({ insight: yesterday }));
      mocked.write.mockResolvedValueOnce({ success: today });
      await renderScreen();
      await waitFor(() => expect(screen.getByText('Today.')).toBeTruthy());

      // The next morning, with the screen still mounted under whatever was on top of it.
      mocked.get.mockResolvedValue({ success: overview({ insight: { ...today, stale: true } }) });
      mocked.write.mockResolvedValueOnce({
        success: { text: 'A new day.', verdict: 'DRIFTING', generatedAt: '2026-11-14T07:00:00Z', stale: false },
      });
      await comeBack();

      await waitFor(() => expect(screen.getByText('A new day.')).toBeTruthy());
      expect(mocked.get).toHaveBeenCalledTimes(2);
      expect(mocked.write).toHaveBeenCalledTimes(2);
      // The questions were topped up within the hour, so that request is not repeated.
      expect(mocked.refill).toHaveBeenCalledTimes(1);
    });

    it('keeps the page and stays quiet when a refresh nobody asked for fails', async () => {
      mockLoad(overview());
      await renderScreen();

      mocked.get.mockResolvedValue({ error: { message: 'offline' } });
      await comeBack();

      expect(mocked.get).toHaveBeenCalledTimes(2);
      expect(mocked.toastError).not.toHaveBeenCalled();
      expect(screen.getByText('You kept most of the week.')).toBeTruthy();
      expect(screen.queryByTestId('second-brain-error')).toBeNull();
    });
  });
});

describe('what you are drifting from', () => {
  it('says each thing in a sentence and hands the assistant a message already written', async () => {
    mockLoad(overview({ drift: drift() }));
    await renderScreen();

    const block = screen.getByTestId('second-brain-drift');
    expect(within(block).getByText("What you're drifting from")).toBeTruthy();
    const items = within(block).getAllByTestId('second-brain-drift-item');
    expect(items).toHaveLength(3);
    expect(within(items[0]).getByText('You did "Read & don\'t scroll" 1 of the last 5 times it came up.')).toBeTruthy();
    expect(within(items[1]).getByText('The goal "Visa interview" is behind its pace with 4 days left.')).toBeTruthy();
    expect(within(items[2]).getByText('Nothing on your routines was checked for 3 days in a row.')).toBeTruthy();

    await act(async () => {
      await fireEvent.press(within(items[0]).getByTestId('second-brain-drift-talk'));
    });

    // In the person's own voice, and only a draft: nothing is sent until they send it.
    expect(mocked.handOver).toHaveBeenCalledTimes(1);
    expect(mocked.handOver).toHaveBeenCalledWith(
      'I did "Read & don\'t scroll" 1 of the last 5 times it came up. Help me work out what is getting in the way and what to change.',
    );
  });

  it('words a habit not done once, a goal ending today and a goal past its date', async () => {
    mockLoad(
      overview({
        drift: [
          drifting({ kind: 'HABIT_SLIPPING', subjectType: 'HABIT', subjectId: 'h1', name: 'Read', asked: 4, checked: 0 }),
          drifting({ kind: 'GOAL_BEHIND', subjectType: 'GOAL', subjectId: 'g1', name: 'Savings', daysRemaining: 0 }),
          drifting({ kind: 'GOAL_BEHIND', subjectType: 'GOAL', subjectId: 'g2', name: 'Visa interview', daysRemaining: -1 }),
        ],
      }),
    );
    await renderScreen();

    const block = screen.getByTestId('second-brain-drift');
    expect(within(block).getByText('You didn\'t do "Read" any of the last 4 times it came up.')).toBeTruthy();
    expect(within(block).getByText('The goal "Savings" is behind its pace and ends today.')).toBeTruthy();
    expect(within(block).getByText('The goal "Visa interview" passed its date 1 day ago.')).toBeTruthy();
  });

  /** An empty card saying so would be a daily non-event in the second place on the screen. */
  it('is not drawn with nothing drifting', async () => {
    mockLoad(overview());
    await renderScreen();

    expect(screen.getByTestId('second-brain-overview')).toBeTruthy();
    expect(screen.queryByTestId('second-brain-drift')).toBeNull();
  });

  it('leaves out an item this build cannot word', async () => {
    mockLoad(
      overview({
        drift: [
          drifting({ kind: 'SOMETHING_NEW' as never, name: 'Read' }),
          // A habit with no numbers would print a sentence with holes.
          drifting({ kind: 'HABIT_SLIPPING', subjectType: 'HABIT', subjectId: 'h1', name: 'Read' }),
        ],
      }),
    );
    await renderScreen();

    expect(screen.queryByTestId('second-brain-drift')).toBeNull();
  });

  /** A draft handed to an assistant that cannot open would turn up in its input days later. */
  it('does not offer the assistant while onboarding is still running', async () => {
    mockLoad(overview({ drift: drift() }));
    await renderScreen({ tutorialDone: false });

    expect(screen.getAllByTestId('second-brain-drift-item')).toHaveLength(3);
    expect(screen.queryByTestId('second-brain-drift-talk')).toBeNull();
  });
});

describe('the week in review', () => {
  it('draws the closed week from what the page read sent', async () => {
    mockLoad(overview({ review: review() }));
    await renderScreen();

    const block = screen.getByTestId('second-brain-review');
    expect(within(block).getByText('Your week in review')).toBeTruthy();
    expect(within(block).getByText('Nov 23 to Nov 29')).toBeTruthy();
    expect(screen.getByTestId('second-brain-review-percent')).toHaveTextContent('78% of your routine done');
    expect(screen.getByTestId('second-brain-review-delta')).toHaveTextContent('14 points above the week before');
    expect(within(block).getByText('21 done, 3 skipped, 6 left open')).toBeTruthy();

    expect(screen.getByTestId('second-brain-review-previous-intention')).toHaveTextContent(
      'Before this week started you said: Read before bed',
    );
    expect(screen.getByTestId('second-brain-review-text')).toHaveTextContent('A steadier week than the last.');

    const slipping = screen.getByTestId('second-brain-review-slipping');
    expect(within(slipping).getByText('Read')).toBeTruthy();
    expect(within(slipping).getByText('1 of 5 times')).toBeTruthy();
    expect(within(slipping).getByText('3 skipped')).toBeTruthy();
    expect(within(screen.getByTestId('second-brain-review-steady')).getByText('Gym')).toBeTruthy();
    expect(within(screen.getByTestId('second-brain-review-recovered')).getByText('Stretch')).toBeTruthy();
    expect(within(screen.getByTestId('second-brain-review-newly-slipping')).getByText('Journal')).toBeTruthy();

    // Past tense: a stored review says how a goal stood then, which is not how it stands now.
    const goals = screen.getByTestId('second-brain-review-goals');
    expect(within(goals).getByText('You completed "Passport".')).toBeTruthy();
    expect(within(goals).getByText('"Visa interview" went from 3 to 5 of 10 sessions.')).toBeTruthy();
    expect(within(goals).getByText('"Savings" was behind its pace with 4 days left.')).toBeTruthy();

    // Only the category that moved. One level with the week before is not news.
    const areas = within(screen.getByTestId('second-brain-review-areas')).getAllByTestId('second-brain-review-area');
    expect(areas).toHaveLength(1);
    expect(within(areas[0]).getByText('Study')).toBeTruthy();
    expect(within(areas[0]).getByText('30%, from 55% the week before')).toBeTruthy();

    expect(screen.getByTestId('second-brain-review-mood')).toHaveTextContent(
      'Your mood averaged 3.6 out of 5 over 5 days, against 3.1 the week before.',
    );
  });

  /** A bar's height is not something TalkBack can read, so each one says its numbers. */
  it('draws the seven days as bars that say their numbers', async () => {
    mockLoad(overview({ review: review() }));
    await renderScreen();

    expect(barLabels('second-brain-review-days')).toEqual([
      'Monday: 4 of 5 done',
      'Tuesday: 5 of 5 done',
      // A skip comes out of both sides, as everywhere else.
      'Wednesday: 2 of 4 done',
      'Thursday: 3 of 5 done',
      'Friday: 4 of 5 done',
      'Saturday: 3 of 3 done',
      'Sunday: nothing to do',
    ]);

    const bars = within(screen.getByTestId('second-brain-review-days')).getAllByTestId('second-brain-bar');
    expect(within(bars[0]).getByText('4/5')).toBeTruthy();
    expect(within(bars[0]).getByText('Mon')).toBeTruthy();
    expect(StyleSheet.flatten(within(bars[0]).getByTestId('second-brain-bar-fill').props.style).height).toBe('80%');
    expect(StyleSheet.flatten(within(bars[2]).getByTestId('second-brain-bar-fill').props.style).height).toBe('50%');
    // A day with nothing left to do is an empty outline, not a bar at zero.
    expect(within(bars[6]).queryByTestId('second-brain-bar-fill')).toBeNull();
  });

  it('leaves out the parts a week does not have', async () => {
    mockLoad(overview({ review: review({ routine: null, goals: null, areas: [], mood: null, text: null, previousIntention: null }) }));
    await renderScreen();

    const block = screen.getByTestId('second-brain-review');
    expect(within(block).getByText('No routine items came up that week.')).toBeTruthy();
    for (const part of ['days', 'text', 'slipping', 'goals', 'areas', 'mood', 'previous-intention']) {
      expect(screen.queryByTestId(`second-brain-review-${part}`)).toBeNull();
    }
    // The line about the week ahead is still asked for.
    expect(screen.getByTestId('second-brain-review-intention-input')).toBeTruthy();
  });

  it('says when a first review shows up while there is none', async () => {
    mockLoad(overview());
    await renderScreen();

    expect(screen.getByTestId('second-brain-review-empty')).toHaveTextContent(
      'Your first review shows up once a week has closed with something in it.',
    );
    expect(mocked.writeReview).not.toHaveBeenCalled();
    expect(mocked.seen).not.toHaveBeenCalled();
  });

  describe('closing the week', () => {
    /**
     * The first visit after a week closes has the server write its review. Once: the request
     * may end in a model call, and the page fires its effects twice in development.
     */
    it('has the server write the review once when one is due, and puts it on the page', async () => {
      mockLoad(overview({ review: null, reviewDue: true }));
      let finish!: (value: unknown) => void;
      mocked.writeReview.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      await renderScreen({ strict: true });

      expect(mocked.writeReview).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('second-brain-review-writing')).toBeTruthy();
      expect(screen.queryByTestId('second-brain-review-empty')).toBeNull();

      await act(async () => {
        finish({ success: review() });
      });

      expect(screen.getByTestId('second-brain-review-text')).toHaveTextContent('A steadier week than the last.');
      expect(screen.queryByTestId('second-brain-review-writing')).toBeNull();
      expect(mocked.writeReview).toHaveBeenCalledTimes(1);
    });

    it('keeps the last review on screen while the new week is written, and then shows the new one', async () => {
      mockLoad(overview({ review: olderReview(), reviewDue: true }));
      let finish!: (value: unknown) => void;
      mocked.writeReview.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      await renderScreen();

      expect(screen.getByTestId('second-brain-review-status')).toHaveTextContent('Closing your week');
      expect(screen.getByTestId('second-brain-review-text')).toHaveTextContent('The week before.');

      await act(async () => {
        finish({ success: review() });
      });

      expect(screen.getByTestId('second-brain-review-text')).toHaveTextContent('A steadier week than the last.');
      expect(screen.queryByTestId('second-brain-review-status')).toBeNull();
    });

    /** The numbers are the server's with or without a model, so this does not wait on the AI. */
    it('asks for the review with the AI switched off, and before any overview exists', async () => {
      mockLoad(overview({ aiAvailable: false, insight: NO_OVERVIEW, review: null, reviewDue: true }));
      mocked.writeReview.mockResolvedValue({ success: review({ text: null }) });
      await renderScreen();

      await waitFor(() => expect(screen.getByTestId('second-brain-review-percent')).toBeTruthy());
      expect(mocked.writeReview).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId('second-brain-review-text')).toBeNull();
      expect(mocked.write).not.toHaveBeenCalled();
    });

    it('asks for nothing when no review is due', async () => {
      mockLoad(overview({ review: review(), reviewDue: false }));
      await renderScreen();

      expect(mocked.writeReview).not.toHaveBeenCalled();
    });

    /**
     * Nobody pressed anything. The block keeps what it had, and a visit more than an hour
     * later asks again. Not one before that: every return to the screen is a visit, and each
     * ask spends a request of the hourly budget.
     */
    it('stays quiet when the review cannot be written', async () => {
      mockLoad(overview({ review: null, reviewDue: true }));
      mocked.writeReview.mockResolvedValue({ error: { message: 'down' } });
      await renderScreen();

      await waitFor(() => expect(mocked.writeReview).toHaveBeenCalledTimes(1));
      expect(screen.getByTestId('second-brain-review-empty')).toBeTruthy();
      expect(mocked.toastError).not.toHaveBeenCalled();

      // Straight back: the server still says one is due, and the hour is not up.
      mocked.writeReview.mockResolvedValue({ success: review() });
      await comeBack();

      await waitFor(() => expect(mocked.get).toHaveBeenCalledTimes(2));
      expect(mocked.writeReview).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('second-brain-review-empty')).toBeTruthy();

      // The next visit after the hour.
      hoursAhead += 2;
      await comeBack();

      await waitFor(() => expect(screen.getByTestId('second-brain-review-text')).toBeTruthy());
      expect(mocked.writeReview).toHaveBeenCalledTimes(2);
    });
  });

  describe('seen', () => {
    /** Only the first time counts on the server, and only the first time is sent. */
    it('records an unread review as seen once, however often it is drawn again', async () => {
      mockLoad(overview({ review: review() }));
      await renderScreen({ strict: true });

      await waitFor(() => expect(mocked.seen).toHaveBeenCalledTimes(1));
      expect(mocked.seen).toHaveBeenCalledWith('rev-1', expect.anything());

      // The page is read again and the server's answer has not caught up yet.
      await comeBack();

      expect(mocked.get.mock.calls.length).toBeGreaterThan(1);
      expect(mocked.seen).toHaveBeenCalledTimes(1);
    });

    it('sends nothing for a review that was already read', async () => {
      mockLoad(overview({ review: review({ seenAt: '2026-11-30T08:00:00Z' }) }));
      await renderScreen();

      expect(screen.getByTestId('second-brain-review-text')).toBeTruthy();
      expect(mocked.seen).not.toHaveBeenCalled();
    });

    it('records a review written during the visit when it comes on screen', async () => {
      mockLoad(overview({ review: null, reviewDue: true }));
      mocked.writeReview.mockResolvedValue({ success: review() });
      await renderScreen();

      await waitFor(() => expect(mocked.seen).toHaveBeenCalledTimes(1));
      expect(mocked.seen).toHaveBeenCalledWith('rev-1', expect.anything());
    });
  });

  describe('earlier weeks', () => {
    /**
     * Most visits read the newest review and leave, so the list of twelve is fetched on the
     * first press of "earlier" and never before.
     */
    it('fetches them the first time somebody pages back, and only then', async () => {
      mockLoad(overview({ review: review() }));
      // The list carries the newest too, as the server sends it.
      mocked.reviews.mockResolvedValue({ success: [review(), olderReview(), oldestReview()] });
      await renderScreen();

      expect(mocked.reviews).not.toHaveBeenCalled();
      expect(isDisabled('second-brain-review-later')).toBe(true);
      expect(isDisabled('second-brain-review-earlier')).toBe(false);

      await press('second-brain-review-earlier');

      expect(mocked.reviews).toHaveBeenCalledTimes(1);
      expect(mocked.reviews).toHaveBeenCalledWith(SECOND_BRAIN_REVIEWS_LIMIT, expect.anything());
      expect(screen.getByTestId('second-brain-review-text')).toHaveTextContent('The week before.');
      expect(within(screen.getByTestId('second-brain-review')).getByText('Nov 16 to Nov 22')).toBeTruthy();
      // Its week ahead is over: what was wanted from it is read, and there is no field.
      expect(screen.getByTestId('second-brain-review-intention-kept')).toHaveTextContent(
        'What you wanted from the week after: Read before bed',
      );
      expect(screen.queryByTestId('second-brain-review-intention-input')).toBeNull();

      await press('second-brain-review-earlier');

      expect(screen.getByTestId('second-brain-review-text')).toHaveTextContent('Two weeks back.');
      expect(isDisabled('second-brain-review-earlier')).toBe(true);
      // An earlier week nobody had opened is recorded as seen when it comes on screen.
      expect(mocked.seen).toHaveBeenCalledWith('rev-00', expect.anything());
      expect(mocked.seen).not.toHaveBeenCalledWith('rev-0', expect.anything());

      await press('second-brain-review-later');
      await press('second-brain-review-later');

      expect(screen.getByTestId('second-brain-review-text')).toHaveTextContent('A steadier week than the last.');
      expect(screen.getByTestId('second-brain-review-intention-input')).toBeTruthy();
      expect(isDisabled('second-brain-review-later')).toBe(true);
      expect(mocked.reviews).toHaveBeenCalledTimes(1);
    });

    /**
     * The first visit after a week closes, before its review exists (or in a week that gets
     * none): the newest review on record is a week old, and its week ahead is over.
     */
    it('takes no intention on a review whose week ahead is over, even when it is the newest', async () => {
      const aWeekOn = [...weeks().slice(1), { weekStart: '2026-11-30', percent: 58 }];
      mockLoad(overview({ review: review({ intention: 'Read before bed', seenAt: '2026-11-30T08:00:00Z' }), weeks: aWeekOn }));
      await renderScreen();

      expect(screen.getByTestId('second-brain-review-intention-kept')).toBeTruthy();
      expect(screen.queryByTestId('second-brain-review-intention-input')).toBeNull();
    });

    it('keeps taking an intention on the review of the last closed week', async () => {
      mockLoad(overview({ review: review({ seenAt: '2026-11-30T08:00:00Z' }), weeks: weeks() }));
      await renderScreen();

      expect(screen.getByTestId('second-brain-review-intention-input')).toBeTruthy();
    });

    it('has nowhere to go back to when the newest review is the only one', async () => {
      mockLoad(overview({ review: review() }));
      mocked.reviews.mockResolvedValue({ success: [review()] });
      await renderScreen();

      await press('second-brain-review-earlier');

      expect(screen.getByTestId('second-brain-review-text')).toHaveTextContent('A steadier week than the last.');
      expect(isDisabled('second-brain-review-earlier')).toBe(true);
    });

    it('stays on the week it shows and says why when they cannot be fetched', async () => {
      mockLoad(overview({ review: review() }));
      mocked.reviews.mockResolvedValue({ error: { message: 'offline' } });
      await renderScreen();

      await press('second-brain-review-earlier');

      expect(mocked.toastError).toHaveBeenCalledWith('offline');
      expect(screen.getByTestId('second-brain-review-text')).toHaveTextContent('A steadier week than the last.');

      // The button is still the way to try again.
      mocked.reviews.mockResolvedValue({ success: [review(), olderReview()] });
      await press('second-brain-review-earlier');

      expect(screen.getByTestId('second-brain-review-text')).toHaveTextContent('The week before.');
      expect(mocked.reviews).toHaveBeenCalledTimes(2);
    });
  });

  describe('what the person wants from the week ahead', () => {
    it('saves one line on the newest review', async () => {
      mockLoad(overview({ review: review() }));
      mocked.intention.mockResolvedValue({ success: review({ intention: 'Sleep before midnight' }) });
      await renderScreen();

      expect(isDisabled('second-brain-review-intention-save')).toBe(true);

      await type('second-brain-review-intention-input', '  Sleep before midnight ');
      await press('second-brain-review-intention-save');

      expect(mocked.intention).toHaveBeenCalledTimes(1);
      expect(mocked.intention).toHaveBeenCalledWith('rev-1', 'Sleep before midnight', expect.anything());
      expect(screen.getByTestId('second-brain-review-intention-saved')).toHaveTextContent(
        'Saved. The assistant keeps it in mind this week.',
      );
      // The field shows what the server kept, and there is nothing new to save.
      expect(screen.getByTestId('second-brain-review-intention-input').props.value).toBe('Sleep before midnight');
      expect(isDisabled('second-brain-review-intention-save')).toBe(true);
    });

    it('opens on what was kept, and a blank save clears it', async () => {
      mockLoad(overview({ review: review({ intention: 'Sleep before midnight' }) }));
      mocked.intention.mockResolvedValue({ success: review({ intention: null }) });
      await renderScreen();

      expect(screen.getByTestId('second-brain-review-intention-input').props.value).toBe('Sleep before midnight');

      await type('second-brain-review-intention-input', '   ');
      await press('second-brain-review-intention-save');

      expect(mocked.intention).toHaveBeenCalledWith('rev-1', '', expect.anything());
      expect(screen.getByTestId('second-brain-review-intention-input').props.value).toBe('');
    });

    it('does not send a line that did not change', async () => {
      mockLoad(overview({ review: review({ intention: 'Sleep before midnight' }) }));
      await renderScreen();

      await type('second-brain-review-intention-input', 'Sleep before midnight  ');
      await press('second-brain-review-intention-save');

      expect(mocked.intention).not.toHaveBeenCalled();
    });

    it('keeps what was typed and says why when the save fails', async () => {
      mockLoad(overview({ review: review() }));
      mocked.intention.mockResolvedValue({ error: { message: 'Not now' } });
      await renderScreen();

      await type('second-brain-review-intention-input', 'Sleep before midnight');
      await press('second-brain-review-intention-save');

      expect(mocked.toastError).toHaveBeenCalledWith('Not now');
      expect(screen.queryByTestId('second-brain-review-intention-saved')).toBeNull();
      expect(screen.getByTestId('second-brain-review-intention-input').props.value).toBe('Sleep before midnight');
      expect(mocked.get).toHaveBeenCalledTimes(1);
    });

    /** A newer review was written meanwhile, on another device. The screen is out of date. */
    it('reads the page again when the week closed under the field', async () => {
      mockLoad(overview({ review: review() }));
      mocked.intention.mockResolvedValue({ error: { errorKey: 'SECOND_BRAIN_REVIEW_CLOSED' } });
      await renderScreen();

      await type('second-brain-review-intention-input', 'Sleep before midnight');
      await press('second-brain-review-intention-save');

      expect(mocked.toastError).toHaveBeenCalledWith("That week is over, so what you wanted from it can't change now.");
      await waitFor(() => expect(mocked.get).toHaveBeenCalledTimes(2));
    });
  });
});

describe('patterns over eight weeks', () => {
  it('draws the eight weeks as bars that say their numbers', async () => {
    mockLoad(overview({ weeks: weeks(), patterns: patterns() }));
    await renderScreen();

    const block = screen.getByTestId('second-brain-patterns');
    expect(within(block).getByText('Patterns over eight weeks')).toBeTruthy();
    expect(within(block).getByText('Routine done, week by week')).toBeTruthy();
    expect(barLabels('second-brain-patterns-weeks')).toEqual([
      'Week of Oct 5: nothing to do',
      'Week of Oct 12: 40%',
      'Week of Oct 19: 55%',
      'Week of Oct 26: 50%',
      'Week of Nov 2: 62%',
      'Week of Nov 9: 70%',
      'Week of Nov 16: 64%',
      'Week of Nov 23: 78%',
    ]);

    const bars = within(screen.getByTestId('second-brain-patterns-weeks')).getAllByTestId('second-brain-bar');
    expect(within(bars[0]).queryByTestId('second-brain-bar-fill')).toBeNull();
    expect(StyleSheet.flatten(within(bars[7]).getByTestId('second-brain-bar-fill').props.style).height).toBe('78%');
    // A date does not fit under a column this narrow, so the two ends carry the axis.
    const chart = within(screen.getByTestId('second-brain-patterns-weeks'));
    expect(chart.getByText('Oct 5', HIDDEN)).toBeTruthy();
    expect(chart.getByText('Nov 23', HIDDEN)).toBeTruthy();
  });

  it('says each pattern in a sentence, labelled by which way it points, and offers the assistant', async () => {
    mockLoad(overview({ weeks: weeks(), patterns: patterns() }));
    await renderScreen();

    const rows = screen.getAllByTestId('second-brain-pattern');
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText('Same weekday')).toBeTruthy();
    expect(within(rows[0]).getByText('You missed "Read" on 5 of the 6 Mondays it came up.')).toBeTruthy();
    expect(within(rows[1]).getByText('Steady run')).toBeTruthy();
    expect(within(rows[1]).getByText('You did "Gym" every time for 6 weeks in a row.')).toBeTruthy();
    expect(within(rows[2]).getByText('Mood and routine')).toBeTruthy();
    expect(within(rows[2]).getByText('You did 40% of your routine on low-mood days and 80% on good ones.')).toBeTruthy();
    expect(screen.queryByTestId('second-brain-patterns-empty')).toBeNull();

    await act(async () => {
      await fireEvent.press(within(rows[0]).getByTestId('second-brain-pattern-talk'));
    });

    expect(mocked.handOver).toHaveBeenCalledTimes(1);
    expect(mocked.handOver).toHaveBeenCalledWith(
      'I missed "Read" on 5 of the 6 Mondays it came up. Help me work out what to change so that day works.',
    );

    // A steady run is offered too: whether to ask more of it is as fair a question.
    await act(async () => {
      await fireEvent.press(within(rows[1]).getByTestId('second-brain-pattern-talk'));
    });
    expect(mocked.handOver).toHaveBeenLastCalledWith(
      'I did "Gym" every time for 6 weeks in a row. Help me decide if it\'s time to ask a bit more of it.',
    );
  });

  /** Eight empty bars would say "you did nothing" about weeks that asked nothing. */
  it('says patterns need history while no week has a number, and draws no bars', async () => {
    mockLoad(overview({ weeks: weeks().map((week) => ({ ...week, percent: null })), patterns: [] }));
    await renderScreen();

    expect(screen.getByTestId('second-brain-patterns-empty')).toHaveTextContent(
      'Patterns need a few weeks of routine history. Keep checking in and they show up here.',
    );
    expect(screen.queryByTestId('second-brain-patterns-weeks')).toBeNull();
  });

  it('says nothing stands out when the weeks have numbers and no pattern came with them', async () => {
    mockLoad(overview({ weeks: weeks(), patterns: [] }));
    await renderScreen();

    expect(screen.getByTestId('second-brain-patterns-weeks')).toBeTruthy();
    expect(screen.getByTestId('second-brain-patterns-empty')).toHaveTextContent('No pattern stands out in these weeks.');
  });

  it('says the block is switched off when the routines source is off', async () => {
    mockLoad(overview({ routine: null, areas: [], weeks: [], patterns: [], sources: withSource('ROUTINES', false) }));
    await renderScreen();

    expect(screen.getByTestId('second-brain-patterns-empty')).toHaveTextContent('This is switched off in your sources.');
  });

  it('leaves out a pattern this build cannot word', async () => {
    mockLoad(
      overview({
        weeks: weeks(),
        patterns: [pattern({ kind: 'SOMETHING_NEW' as never }), pattern({ kind: 'FALLING', fromPercent: 80, toPercent: 40 })],
      }),
    );
    await renderScreen();

    const rows = screen.getAllByTestId('second-brain-pattern');
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByText('"Read" fell from 80% to 40% across the last eight weeks.')).toBeTruthy();
  });

  it('does not offer the assistant while onboarding is still running', async () => {
    mockLoad(overview({ weeks: weeks(), patterns: patterns() }));
    await renderScreen({ tutorialDone: false });

    expect(screen.getAllByTestId('second-brain-pattern')).toHaveLength(3);
    expect(screen.queryByTestId('second-brain-pattern-talk')).toBeNull();
  });
});

/**
 * `rememberAboutUser` and `rememberAboutItem` write a profile line or a note while this
 * screen may be open under the chat. The assistant's turn reports the `secondBrain` domain,
 * `useAgentRefresh` passes it on, and the screen reads itself again behind what it shows.
 */
describe('the assistant writing while the screen is open', () => {
  it('reads the page again, quietly, and stops listening once the screen is gone', async () => {
    mockLoad(overview());
    const view = await renderScreen();

    mocked.get.mockResolvedValue({
      success: overview({ facts: [...overview().facts, fact('f8', 'ABOUT', 'Has a daughter', 'ASSISTANT')] }),
    });
    await act(async () => {
      refreshSecondBrain();
    });

    expect(mocked.get).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Has a daughter')).toBeTruthy();
    expect(screen.queryByTestId('second-brain-skeleton')).toBeNull();

    // Nobody asked the screen for anything, so a read that fails says nothing.
    mocked.get.mockResolvedValue({ error: { message: 'offline' } });
    await act(async () => {
      refreshSecondBrain();
    });

    expect(mocked.get).toHaveBeenCalledTimes(3);
    expect(mocked.toastError).not.toHaveBeenCalled();
    expect(screen.getByText('Has a daughter')).toBeTruthy();

    await act(async () => {
      await view.unmount();
    });
    await act(async () => {
      refreshSecondBrain();
    });

    expect(mocked.get).toHaveBeenCalledTimes(3);
  });
});

describe('the assistant writing while the screen is buried in the stack', () => {
  /**
   * The phone keeps a Second Brain screen mounted under whatever was pushed on top, and a visit
   * through "More" pushes another one. Each copy hearing the event would read, and a read can
   * set off the review write and the overview rewrite, once per copy.
   */
  it('reads only while it is the screen in view', async () => {
    mockLoad(overview());
    await renderScreen();
    expect(mocked.get).toHaveBeenCalledTimes(1);

    await goUnder();
    await act(async () => {
      refreshSecondBrain();
    });
    expect(mocked.get).toHaveBeenCalledTimes(1);

    // Coming back reads the screen by itself, and from then on it listens again.
    await comeBack();
    await waitFor(() => expect(mocked.get.mock.calls.length).toBeGreaterThan(1));
    const reads = mocked.get.mock.calls.length;
    await act(async () => {
      refreshSecondBrain();
    });
    expect(mocked.get.mock.calls.length).toBe(reads + 1);
  });
});

describe('new things and where lines come from', () => {
  /**
   * A habit created after the first visit gets its own question. The answer is why it
   * started, which becomes a note on the habit; where it lands is the server's call, so the
   * screen reads itself again.
   */
  it('asks about something new like any question, and reads the page again for the note it left', async () => {
    const newThing = question(
      'q7',
      'NEW_THING',
      'You started the habit "Gym". What led you to it, and what usually gets in the way?',
    );
    mockLoad(overview({ questions: [newThing] }));
    mocked.answer.mockResolvedValue({
      success: {
        question: { ...newThing, status: 'ANSWERED', answer: 'More energy. Rain stops me.' },
        learned: [],
        notes: [note('n9', 'More energy. Rain stops me.')],
      },
    });
    await renderScreen();

    expect(within(screen.getByTestId('second-brain-question')).getByText('Something new')).toBeTruthy();

    // What the server answers once the note is filed under the habit.
    mockLoad(overview({ questions: [], memory: memory() }));
    const readsBefore = mocked.get.mock.calls.length;
    await type('second-brain-answer-input', 'More energy. Rain stops me.');
    await press('second-brain-answer-send');

    const notes = screen.getByTestId('second-brain-answer-notes');
    expect(within(notes).getByText('Added to what Beyou remembers')).toBeTruthy();
    expect(screen.queryByText('Noted. Nothing new for your profile in that one.')).toBeNull();
    // Why a thing started is a note, not a request, so there is nothing to hand over.
    expect(screen.queryByTestId('second-brain-act')).toBeNull();
    await waitFor(() => expect(mocked.get.mock.calls.length).toBe(readsBefore + 1));
    expect(screen.getAllByTestId('second-brain-memory-group')).toHaveLength(2);
  });

  it('says which profile lines the assistant wrote, and says nothing of the ones typed', async () => {
    mockLoad(overview({ facts: [fact('f1', 'LIKE', 'Cooking on Sundays'), fact('f2', 'ABOUT', 'Has a daughter', 'ASSISTANT')] }));
    await renderScreen();

    expect(within(screen.getByTestId('second-brain-facts-ABOUT')).getByText('From the assistant')).toBeTruthy();
    expect(within(screen.getByTestId('second-brain-facts-LIKE')).queryByTestId('second-brain-fact-origin')).toBeNull();
  });
});

describe('what Beyou remembers', () => {
  it('groups the notes by category, each thing with its timeline and each note with where it came from', async () => {
    mockLoad(overview({ memory: memory() }));
    await renderScreen();

    const groups = screen.getAllByTestId('second-brain-memory-group');
    expect(groups).toHaveLength(2);
    expect(within(groups[0]).getAllByText('Health').length).toBeGreaterThan(0);
    expect(within(groups[1]).getByText('Routines and other notes')).toBeTruthy();

    const subjects = within(groups[0]).getAllByTestId('second-brain-memory-subject');
    expect(subjects).toHaveLength(3);
    expect(within(subjects[0]).getByText('Category')).toBeTruthy();
    expect(within(subjects[0]).getByText(/From the assistant/)).toBeTruthy();
    // Oldest first, as the server sends them.
    const gym = within(subjects[1]).getAllByTestId('second-brain-note');
    expect(within(gym[0]).getByText('Wants more energy for work')).toBeTruthy();
    expect(within(gym[1]).getByText('Rain is what stops it')).toBeTruthy();
    expect(within(gym[0]).getByText(/From an answer/)).toBeTruthy();
    // The habit is gone, and its name alone would not say so.
    expect(within(subjects[2]).getByTestId('second-brain-memory-deleted')).toHaveTextContent('Deleted habit');
    expect(within(subjects[1]).queryByTestId('second-brain-memory-deleted')).toBeNull();
    expect(within(groups[1]).getByText(/Written by you/)).toBeTruthy();
  });

  it('says where notes come from while there are none', async () => {
    mockLoad(overview());
    await renderScreen();

    expect(screen.getByTestId('second-brain-memory-empty')).toHaveTextContent(
      'Nothing yet. Notes show up here as you answer questions and talk to the assistant.',
    );
  });

  /** An edit keeps where the note came from. The screen shows what the server says. */
  it('edits a note in place and shows the origin the server kept', async () => {
    mockLoad(overview({ memory: memory() }));
    mocked.editNote.mockResolvedValue({ success: note('n3', 'Rain and cold stop it', 'ASSISTANT') });
    await renderScreen();

    await press('second-brain-note-edit-n3');
    expect(screen.getByTestId('second-brain-note-input').props.value).toBe('Rain is what stops it');
    await type('second-brain-note-input', ' Rain and cold stop it ');
    await press('second-brain-note-save');

    expect(mocked.editNote).toHaveBeenCalledWith('n3', 'Rain and cold stop it', expect.anything());
    expect(screen.queryByTestId('second-brain-note-form')).toBeNull();
    const edited = screen.getAllByTestId('second-brain-note').find((row) => within(row).queryByText('Rain and cold stop it'));
    expect(edited).toBeTruthy();
    expect(within(edited!).getByText(/From the assistant/)).toBeTruthy();
  });

  it('deletes a note at once, and a thing left with no notes goes with it', async () => {
    mockLoad(overview({ memory: memory() }));
    mocked.deleteNote.mockResolvedValue({ success: true });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderScreen();

    await press('second-brain-note-delete-n4');

    expect(mocked.deleteNote).toHaveBeenCalledWith('n4', expect.anything());
    expect(screen.queryByText('Swimming')).toBeNull();
    expect(screen.getAllByTestId('second-brain-memory-subject')).toHaveLength(3);
    // Like a profile line: nothing asked in between.
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it('reads the page again when the note was already gone', async () => {
    mockLoad(overview({ memory: memory() }));
    mocked.deleteNote.mockResolvedValue({ error: { errorKey: 'SECOND_BRAIN_NOTE_NOT_FOUND' } });
    await renderScreen();
    const readsBefore = mocked.get.mock.calls.length;

    await press('second-brain-note-delete-n2');

    expect(mocked.toastError).toHaveBeenCalledWith("We couldn't find that note. It may have been deleted.");
    await waitFor(() => expect(mocked.get.mock.calls.length).toBe(readsBefore + 1));
  });
});

describe("the assistant's old note", () => {
  it('is not shown once nothing is left of it', async () => {
    mockLoad(overview());
    await renderScreen();

    expect(screen.getByTestId('second-brain-memory')).toBeTruthy();
    expect(screen.queryByTestId('second-brain-old-note')).toBeNull();
  });

  it('keeps a line in the profile, sending it back exactly as it came', async () => {
    mockLoad(overview({ oldNote: ['Has two kids.', 'Likes tea.'] }));
    mocked.keepLine.mockResolvedValue({
      success: { lines: ['Likes tea.'], fact: fact('f9', 'ABOUT', 'Has two kids.', 'OLD_NOTE') },
    });
    await renderScreen();

    await act(async () => {
      await fireEvent.press(within(screen.getAllByTestId('second-brain-old-note-line')[0]).getByTestId('second-brain-old-note-keep'));
    });

    expect(mocked.keepLine).toHaveBeenCalledWith('Has two kids.', expect.anything());
    expect(screen.getAllByTestId('second-brain-old-note-line')).toHaveLength(1);
    const about = screen.getByTestId('second-brain-facts-ABOUT');
    expect(within(about).getByText('Has two kids.')).toBeTruthy();
    expect(within(about).getByText("Kept from the assistant's old note")).toBeTruthy();
  });

  it('says the profile is full, in the block, and leaves the line where it was', async () => {
    mockLoad(overview({ oldNote: ['Has two kids.'] }));
    mocked.keepLine.mockResolvedValue({ error: { errorKey: 'SECOND_BRAIN_FACT_LIMIT_REACHED' } });
    await renderScreen();

    await press('second-brain-old-note-keep');

    expect(screen.getByTestId('second-brain-old-note-full')).toHaveTextContent(
      'Your profile is full at 20 lines. Remove one to add another.',
    );
    expect(screen.getByTestId('second-brain-old-note-line')).toHaveTextContent(/Has two kids\./);
    expect(mocked.toastError).not.toHaveBeenCalled();
  });

  it('drops a line, and the block goes once none is left', async () => {
    mockLoad(overview({ oldNote: ['Has two kids.'] }));
    mocked.discardLine.mockResolvedValue({ success: { lines: [], fact: null } });
    await renderScreen();

    await press('second-brain-old-note-discard');

    expect(mocked.discardLine).toHaveBeenCalledWith('Has two kids.', expect.anything());
    expect(screen.queryByTestId('second-brain-old-note')).toBeNull();
  });

  it('asks before deleting the whole note', async () => {
    mockLoad(overview({ oldNote: ['Has two kids.', 'Likes tea.'] }));
    mocked.clearOldNote.mockResolvedValue({ success: true });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderScreen();

    await press('second-brain-old-note-clear');

    expect(alert).toHaveBeenCalledTimes(1);
    const [title, body, buttons] = alert.mock.calls[0];
    expect(title).toBe('Delete the whole old note?');
    expect(body).toMatch(/move it to your profile first/);
    expect(mocked.clearOldNote).not.toHaveBeenCalled();

    const confirm = buttons?.find((button) => button.style === 'destructive');
    await act(async () => {
      confirm?.onPress?.();
    });

    expect(mocked.clearOldNote).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('second-brain-old-note')).toBeNull();
    alert.mockRestore();
  });
});

/**
 * The apps the assistant may use sit under the six source switches, and are not one of them:
 * the switches decide what this page reads, the levels decide what the assistant may use in a
 * chat. The block says so, since the two look alike.
 */
describe('connected apps under the source switches', () => {
  it('draws the block last, after the sources, with the line that tells the two apart', async () => {
    (getConnections as jest.Mock).mockResolvedValue({ success: connected({ gmail: 'ACT' }) });
    mockLoad(overview());
    await renderScreen();

    const block = await screen.findByTestId('second-brain-connected-apps');
    await waitFor(() => expect(within(block).getByTestId('connections-account')).toHaveTextContent('Connected as person@gmail.com'));
    expect(
      within(block).getByText('These are for the assistant in chat. The switches above still decide what Second Brain reads.'),
    ).toBeTruthy();
    expect(within(block).getByTestId('connections-level-GMAIL-ACT')).toBeSelected();

    const order = screen
      .getAllByTestId(/^second-brain-(memory|sources|connected-apps)$/)
      .map((item) => item.props.testID);
    expect(order).toEqual(['second-brain-memory', 'second-brain-sources', 'second-brain-connected-apps']);
    expect(getConnections).toHaveBeenCalledTimes(1);
  });

  it('leaves the source switches as they were, whatever the assistant may use', async () => {
    mockLoad(overview());
    await renderScreen();

    await screen.findByTestId('second-brain-connected-apps');
    for (const source of SECOND_BRAIN_SOURCES) expect(switchOf(source)).toBeTruthy();
    expect(mocked.setSource).not.toHaveBeenCalled();
  });

  it('is not drawn while the page is still loading', async () => {
    mocked.get.mockReturnValue(new Promise(() => {}));
    await renderScreen();

    expect(screen.queryByTestId('second-brain-connected-apps')).toBeNull();
    expect(getConnections).not.toHaveBeenCalled();
  });
});

describe('useSecondBrain', () => {
  const stale = () => overview({ insight: { ...overview().insight, stale: true } });

  async function mountHook() {
    const view = await renderHook(() => useSecondBrain());
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    return view;
  }

  /** The timer keeps a screen current. Nobody arrived, so it earns no new model call. */
  it('does not count the refresh timer as a visit', async () => {
    mockLoad(stale());
    // The rewrite keeps failing, so the overview is still stale on every later read.
    mocked.write.mockResolvedValue({ error: { message: 'down' } });
    const { result } = await mountHook();
    await waitFor(() => expect(mocked.write).toHaveBeenCalledTimes(1));
    // A failed write reads the page once more before it says so (the overview may have been
    // written all the same). That read finds the old overview, and it starts no new write.
    await waitFor(() => expect(result.current.insightError).not.toBeNull());
    expect(mocked.get).toHaveBeenCalledTimes(2);

    await act(async () => {
      await result.current.refresh('interval');
    });
    expect(mocked.get).toHaveBeenCalledTimes(3);
    expect(mocked.write).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.refresh('dayChange');
    });
    expect(mocked.write).toHaveBeenCalledTimes(2);
  });

  /** The next visit reads the page anyway, so a screen that is gone spends no request on it. */
  it('does not read the page again for a write that fails after the screen is gone', async () => {
    mockLoad(overview({ insight: NO_OVERVIEW }));
    let fail!: (value: unknown) => void;
    mocked.write.mockReturnValue(new Promise((resolve) => (fail = resolve)));
    const view = await mountHook();
    await act(async () => {
      void view.result.current.writeInsight();
    });
    expect(mocked.write).toHaveBeenCalledTimes(1);

    await act(async () => {
      await view.unmount();
    });
    await act(async () => {
      fail({ error: { message: 'Network request failed' } });
    });

    expect(mocked.get).toHaveBeenCalledTimes(1);
  });

  /**
   * The server goes on saying a review is due for a week whose paragraph keeps failing, and
   * every quiet read hears it. The request may end in a model call, so it is made once per
   * visit and not within an hour of the last one. Coming back is a visit; the timer and the
   * assistant's nudge are not.
   */
  it('asks for the weekly review once per visit and once an hour, however often the page is read again', async () => {
    mockLoad(overview({ review: null, reviewDue: true }));
    const { result } = await mountHook();
    await waitFor(() => expect(mocked.writeReview).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.reviewWriting).toBe(false));

    await act(async () => {
      await result.current.refresh('interval');
    });
    await act(async () => {
      refreshSecondBrain();
    });
    expect(mocked.get).toHaveBeenCalledTimes(3);
    expect(mocked.writeReview).toHaveBeenCalledTimes(1);

    // A visit, with the hour since the last ask not up yet.
    await act(async () => {
      await result.current.refresh('foreground');
    });
    expect(mocked.get).toHaveBeenCalledTimes(4);
    expect(mocked.writeReview).toHaveBeenCalledTimes(1);

    // That visit has not had its ask. The first read after the hour is up makes it, and the
    // reads after that are back to asking for nothing, however much later they come.
    hoursAhead += 2;
    await act(async () => {
      await result.current.refresh('interval');
    });
    expect(mocked.get).toHaveBeenCalledTimes(5);
    expect(mocked.writeReview).toHaveBeenCalledTimes(2);
    hoursAhead += 2;
    await act(async () => {
      await result.current.refresh('interval');
    });
    expect(mocked.get).toHaveBeenCalledTimes(6);
    expect(mocked.writeReview).toHaveBeenCalledTimes(2);

    await act(async () => {
      await result.current.refresh('foreground');
    });
    expect(mocked.writeReview).toHaveBeenCalledTimes(3);
    // Nobody pressed anything, so a week with nothing to say is not announced.
    expect(mocked.toastError).not.toHaveBeenCalled();
  });

  it('does not start a second review write while one is still out', async () => {
    mockLoad(overview({ review: null, reviewDue: true }));
    mocked.writeReview.mockReturnValue(new Promise(() => {}));
    const { result } = await mountHook();
    await waitFor(() => expect(result.current.reviewWriting).toBe(true));

    await act(async () => {
      await result.current.refresh('foreground');
    });

    expect(mocked.writeReview).toHaveBeenCalledTimes(1);
  });

  /** The briefing may mention the review once more otherwise, so the report is tried again. */
  it('reports a review as seen again when the first report failed, and then no more', async () => {
    mockLoad(overview({ review: review() }));
    mocked.seen.mockResolvedValueOnce({ error: { message: 'offline' } });
    const { result } = await mountHook();

    await act(async () => {
      result.current.markReviewSeen(review());
    });
    await act(async () => {
      result.current.markReviewSeen(review());
    });
    expect(mocked.seen).toHaveBeenCalledTimes(2);

    await act(async () => {
      result.current.markReviewSeen(review());
    });
    expect(mocked.seen).toHaveBeenCalledTimes(2);
    expect(mocked.toastError).not.toHaveBeenCalled();
  });

  it('fetches the earlier reviews once, however often it is asked while the fetch is out', async () => {
    mockLoad(overview({ review: review() }));
    let land!: (value: unknown) => void;
    mocked.reviews.mockReturnValue(new Promise((resolve) => (land = resolve)));
    const { result } = await mountHook();

    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    await act(async () => {
      first = result.current.loadEarlierReviews();
      second = result.current.loadEarlierReviews();
    });
    expect(result.current.loadingReviews).toBe(true);
    await act(async () => {
      land({ success: [review(), olderReview()] });
      await Promise.all([first, second]);
    });

    expect(mocked.reviews).toHaveBeenCalledTimes(1);
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    // The page's own review first, and its copy in the fetched list dropped.
    expect(result.current.reviews.map((item) => item.id)).toEqual(['rev-1', 'rev-0']);
    expect(result.current.earlierReviewsLoaded).toBe(true);
  });

  /**
   * An empty list is always due, whatever the stamp says. Without the once-per-visit rule a
   * screen left open on "no questions" would ask the costly route again on every refresh.
   */
  it('asks for questions once per visit, however often the page is read again', async () => {
    mocked.get.mockResolvedValue({ success: overview({ questions: [] }) });
    mocked.refill.mockResolvedValue({ success: [] });
    const { result } = await mountHook();
    await waitFor(() => expect(mocked.refill).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.refilling).toBe(false));

    await act(async () => {
      await result.current.refresh('interval');
    });
    expect(mocked.get).toHaveBeenCalledTimes(2);
    expect(mocked.refill).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.refresh('foreground');
    });
    expect(mocked.refill).toHaveBeenCalledTimes(2);
  });

  /** Both can take a model call's time, long enough to leave the screen and come back. */
  it('does not repeat a refill or a rewrite that is still out when the person comes back', async () => {
    mocked.get.mockResolvedValue({ success: stale() });
    mocked.refill.mockReturnValue(new Promise(() => {}));
    mocked.write.mockReturnValue(new Promise(() => {}));
    const { result } = await mountHook();
    await waitFor(() => expect(result.current.writing && result.current.refilling).toBe(true));

    await act(async () => {
      await result.current.refresh('foreground');
    });

    expect(mocked.refill).toHaveBeenCalledTimes(1);
    expect(mocked.write).toHaveBeenCalledTimes(1);
  });

  /**
   * A refresh that set off before a write and lands after it carries the page as it was
   * before the write. Painted as it comes, the skipped question would be back on screen.
   */
  it('reads again when a write lands while a read is in flight', async () => {
    const two = [question('q1', 'FOLLOW_UP', 'First?'), question('q2', 'FOLLOW_UP', 'Second?')];
    mockLoad(overview({ questions: two }));
    mocked.skip.mockResolvedValue({ success: { ...two[0], status: 'SKIPPED' } });
    const { result } = await mountHook();
    // Let the automatic refill land first: its answer is the question list too.
    await waitFor(() => expect(mocked.refill).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.refilling).toBe(false));

    let land!: (value: unknown) => void;
    mocked.get.mockReturnValueOnce(new Promise((resolve) => (land = resolve)));
    // Started and left in flight: the read's answer is held back until after the skip.
    let refreshing!: Promise<void>;
    await act(async () => {
      refreshing = result.current.refresh('interval');
    });
    await act(async () => {
      await result.current.skip('q1');
    });
    expect(result.current.overview?.questions.map((item) => item.id)).toEqual(['q2']);

    mocked.get.mockResolvedValue({ success: overview({ questions: [two[1]] }) });
    await act(async () => {
      land({ success: overview({ questions: two }) });
      await refreshing;
    });

    expect(mocked.get).toHaveBeenCalledTimes(3);
    expect(result.current.overview?.questions.map((item) => item.id)).toEqual(['q2']);
  });
});
