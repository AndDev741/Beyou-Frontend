/**
 * One topic's cards and archived topics on the phone: the home opens a review of a single topic,
 * lists archived topics apart and brings one back, the review screen reads a topic's own queue,
 * and a topic's "⋯" archives it. Each call goes to the endpoint the web uses.
 * Boundary mocked = @beyou/api HttpClient + expo-router + notify.
 */
jest.mock('../src/notify', () => ({ notify: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true };
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (callback: () => void | (() => void)) => require('react').useEffect(() => callback(), [callback]),
}));

import { Provider } from 'react-redux';
import { render, screen, fireEvent, act } from '@testing-library/react-native';
import { ApiError, setHttpClient, setLogger } from '@beyou/api';
import { enterNotebookPage } from '@beyou/state';
import '../src/i18n';
import { makeStore } from '../src/store';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import { notify } from '../src/notify';
import NotebookHomeScreen from '../app/(app)/notebook/index';
import NotebookReviewScreen from '../app/notebook-review';
import PageActions from '../src/notebook/PageActions';

const topic = (id: string, title: string) => ({
  id, title, icon: null, description: null, progress: { done: 1, total: 4 }, cardsDue: 0, sourcesCount: 0, next: null,
  goal: null, habit: null, preview: [], previewEdges: [], updatedAt: '2026-12-01T00:00:00Z',
});

const archivedTopic = { id: 't9', title: 'English', icon: null, progress: { done: 2, total: 5 }, cardsDue: 3, archivedAt: '2026-12-15T10:00:00Z' };

const topicPage = (archivedAt: string | null) => ({
  id: 'se', kind: 'TOPIC', topicId: null, parentId: null, title: 'Software Engineering', icon: null, description: null,
  content: null, contentRevision: 0,
  status: 'TO_STUDY', statusManual: false, hasBoard: false, progress: { done: 0, total: 1 },
  breadcrumb: [{ id: 'se', title: 'Software Engineering', icon: null }],
  goal: null, category: null, habit: null, focusMinutes: 0, cardsTotal: 0, cardsDue: 0, sourcesCount: 0,
  updatedAt: '2026-10-09T00:00:00Z', topicArchivedAt: archivedAt,
});

const card = {
  id: 'c1', pageId: 'p', pageTitle: 'Trees', topicId: 't1', topicTitle: 'Law',
  front: 'Front', back: 'Back', sourceLabel: null, intervals: { AGAIN: 0, HARD: 2, GOOD: 4, EASY: 9 },
};

let homes: unknown[] = [];
let pages: unknown[] = [];
let putAnswer: () => Promise<unknown> = async () => ({ data: undefined, headers: {} });
let calls: { method: string; url: string; body?: any; params?: any }[] = [];

beforeEach(() => {
  mockParams = {};
  calls = [];
  homes = [];
  pages = [];
  putAnswer = async () => ({ data: undefined, headers: {} });
  jest.clearAllMocks();
  setLogger({ error: () => {} });
  setHttpClient({
    get: async (url: string, config?: { params?: unknown }) => {
      calls.push({ method: 'GET', url, params: config?.params });
      if (url === '/notebook/home') return { data: homes.length > 1 ? homes.shift() : homes[0], headers: {} };
      if (url === '/notebook/drafts') return { data: [], headers: {} };
      if (url === '/notebook/cycles/today') {
        return {
          data: { date: '2026-12-16', weekday: 'WEDNESDAY', plannedMinutes: 0, studiedMinutes: 0, blocksDone: 0, blocksTotal: 0, cycles: [], restingCycles: [] },
          headers: {},
        };
      }
      if (url === '/notebook/cards/due') return { data: { cards: [card], total: 1, streak: 0 }, headers: {} };
      if (url.startsWith('/notebook/pages/')) return { data: pages.length > 1 ? pages.shift() : pages[0], headers: {} };
      return { data: [], headers: {} };
    },
    post: async () => ({ data: {}, headers: {} }),
    put: async (url: string, body: any) => {
      calls.push({ method: 'PUT', url, body });
      return putAnswer();
    },
    patch: async () => ({ data: {}, headers: {} }),
    delete: async () => ({ data: undefined, headers: {} }),
  } as never);
});

const wrap = (ui: React.ReactElement, store = makeStore()) => (
  <Provider store={store}>
    <BeyouThemeProvider>{ui}</BeyouThemeProvider>
  </Provider>
);

const press = async (testID: string) => {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
};

const home = (over: Record<string, unknown> = {}) => ({
  topics: [], continueStudying: null, review: { due: 0, byTopic: [], streak: 0 }, archived: [], ...over,
});

describe('one topic at a time on the home', () => {
  it('opens a review of just the topic tapped', async () => {
    homes = [home({
      topics: [topic('t1', 'Law'), topic('t2', 'Computing')],
      review: { due: 7, streak: 0, byTopic: [{ topicId: 't1', title: 'Law', due: 4 }, { topicId: 't2', title: 'Computing', due: 3 }] },
    })];
    await act(async () => {
      render(wrap(<NotebookHomeScreen />));
    });

    await press('notebook-review-topic-t2');
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/notebook-review', params: { topic: 't2' } });
    expect(screen.getByLabelText('Review only Computing, 3 due')).toBeTruthy();
  });

  it('offers no per-topic way in when one topic holds every card', async () => {
    homes = [home({ topics: [topic('t1', 'Law')], review: { due: 4, streak: 0, byTopic: [{ topicId: 't1', title: 'Law', due: 4 }] } })];
    await act(async () => {
      render(wrap(<NotebookHomeScreen />));
    });

    expect(screen.getByTestId('notebook-review-now')).toBeTruthy();
    expect(screen.queryByTestId('notebook-review-topics')).toBeNull();
  });
});

describe('archived topics on the home', () => {
  it('folds them away, opens one, and brings one back', async () => {
    homes = [
      home({ topics: [topic('t1', 'Law')], archived: [archivedTopic] }),
      home({ topics: [topic('t1', 'Law'), topic('t9', 'English')] }),
    ];
    await act(async () => {
      render(wrap(<NotebookHomeScreen />));
    });

    expect(screen.getAllByTestId('notebook-topic-card')).toHaveLength(1);
    expect(screen.queryByTestId('archived-topic')).toBeNull();
    await press('notebook-archived-toggle');
    expect(screen.getByText('2/5 · 3 cards due')).toBeTruthy();

    await press('archived-topic-open');
    expect(mockRouter.push).toHaveBeenCalledWith('/notebook/t9');

    await press('archived-topic-restore');
    expect(calls).toContainEqual({ method: 'PUT', url: '/notebook/topics/t9/archive', body: { archived: false } });
    expect(notify.success).toHaveBeenCalledWith("Topic's back on your home");
    expect(screen.getAllByTestId('notebook-topic-card')).toHaveLength(2);
    expect(screen.queryByTestId('notebook-archived')).toBeNull();
  });

  it('does not call a notebook with only archived topics empty', async () => {
    homes = [home({ archived: [archivedTopic] })];
    await act(async () => {
      render(wrap(<NotebookHomeScreen />));
    });

    expect(screen.getByTestId('notebook-archived')).toBeTruthy();
    expect(screen.queryByTestId('notebook-empty')).toBeNull();
  });
});

describe("a topic's own review", () => {
  it("reads that topic's queue and says whose cards they are", async () => {
    mockParams = { topic: 't1' };
    await act(async () => {
      render(wrap(<NotebookReviewScreen />));
    });

    const due = calls.filter((call) => call.url === '/notebook/cards/due');
    expect(due).toEqual([{ method: 'GET', url: '/notebook/cards/due', params: { topicId: 't1' } }]);
    expect(screen.getByTestId('notebook-review-topic').props.children).toBe('Only Law');
  });

  it('the general review names no topic', async () => {
    await act(async () => {
      render(wrap(<NotebookReviewScreen />));
    });

    const due = calls.filter((call) => call.url === '/notebook/cards/due');
    expect(due).toHaveLength(1);
    expect(due[0].params?.topicId).toBeUndefined();
    expect(screen.queryByTestId('notebook-review-topic')).toBeNull();
  });
});

describe("archiving from a topic's ⋯", () => {
  const renderActions = async (page: ReturnType<typeof topicPage> | Record<string, unknown>) => {
    const store = makeStore();
    store.dispatch(enterNotebookPage(page as never));
    await act(async () => {
      render(wrap(<PageActions page={page as never} open onClose={() => {}} />, store));
    });
    return store;
  };

  it('archives the topic and reads the page again so the screen shows it', async () => {
    pages = [topicPage('2026-12-16T09:00:00Z')];
    const store = await renderActions(topicPage(null));

    expect(screen.getByText('Archive topic')).toBeTruthy();
    await press('page-action-archive');

    expect(calls).toContainEqual({ method: 'PUT', url: '/notebook/topics/se/archive', body: { archived: true } });
    expect(notify.success).toHaveBeenCalledWith('Topic archived');
    expect(store.getState().notebook.pages.se.topicArchivedAt).toBe('2026-12-16T09:00:00Z');
  });

  it('names the study cycle that keeps a topic from being archived', async () => {
    putAnswer = async () => {
      throw new ApiError(409, { errorKey: 'NOTEBOOK_TOPIC_IN_CYCLE', details: { cycleId: 'c1', cycleName: 'Exam' } });
    };
    await renderActions(topicPage(null));

    await press('page-action-archive');

    expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('"Exam"'));
  });

  it('offers unarchive on an archived topic', async () => {
    await renderActions(topicPage('2026-12-16T09:00:00Z'));
    expect(screen.getByText('Unarchive')).toBeTruthy();
  });

  it('a page that is not a topic has no archive action', async () => {
    await renderActions({ ...topicPage(null), id: 'ds', kind: 'PAGE', topicId: 'se', parentId: 'se' });
    expect(screen.queryByTestId('page-action-archive')).toBeNull();
  });
});
