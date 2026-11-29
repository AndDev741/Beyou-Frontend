/**
 * The book reader screen. pdf.js runs in a web view jest has no browser for, so the web view
 * (BookReaderDom) is replaced by a stand-in that keeps the props it was given and answers the
 * screen's calls with spies. What is under test is the screen's half: the source and its signed
 * link, the page bar, highlights made from a selection and pressed later, the selection bar's
 * actions (the chat hand-off, quick actions, quotes into the notes), a fresh link when the reader
 * fails, and where the person stopped saved on the way out.
 * Boundary mocked = @beyou/api HttpClient + expo-router + notify + the web view.
 */
jest.mock('../src/notify', () => ({ notify: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
}));

const mockReader = {
  props: null as null | Record<string, any>,
  handle: { clearSelection: jest.fn() },
};
jest.mock('../src/notebook/book/BookReaderDom', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: function BookReaderDomStandIn(props: Record<string, any>) {
      mockReader.props = props;
      React.useImperativeHandle(props.ref, () => mockReader.handle);
      return null;
    },
  };
});

import { Provider } from 'react-redux';
import { render, renderHook, screen, fireEvent, act, waitFor } from '@testing-library/react-native';
import { setHttpClient, setLogger } from '@beyou/api';
import '../src/i18n';
import { makeStore } from '../src/store';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import { notify } from '../src/notify';
import { takePassage, usePassageHandOff } from '../src/notebook/book/passageHandOff';
import NotebookBookScreen from '../app/notebook-book';

const book = {
  id: 'book', pageId: 'ds', pageTitle: 'Data Structures', inherited: false, kind: 'PDF', title: 'OSTEP', url: null,
  status: 'READY', progress: 100, errorKey: null, enabled: true, pageCount: 300, charCount: 1000,
  createdAt: '2026-11-29T00:00:00Z', hasFile: true, fileSize: 1000, fileSha256: 'ab', readingPage: 42,
};
const highlight = (id: string, note: string | null = null) => ({
  id, sourceId: 'book', pageNumber: 12, rects: [{ x: 0.1, y: 0.2, w: 0.5, h: 0.02 }], quote: 'The smallest key sits on top.',
  prefix: null, suffix: null, color: 'YELLOW', note, createdAt: '2026-11-29T00:00:00Z', updatedAt: '2026-11-29T00:00:00Z',
});
const selection = {
  pageNumber: 12,
  rects: [{ x: 0.1, y: 0.3, w: 0.6, h: 0.02 }],
  quote: '  A heap   keeps the smallest\nkey on top. ',
  prefix: 'Before it. ',
  suffix: ' After it.',
  anchor: { x: 10, y: 200, width: 200, height: 18 },
};

let calls: { method: string; url: string; body?: any }[] = [];
let linkCount = 0;
let highlights: ReturnType<typeof highlight>[] = [];

beforeEach(() => {
  calls = [];
  linkCount = 0;
  highlights = [highlight('h1', 'Remember this')];
  mockParams = { pageId: 'ds', sourceId: 'book', from: 'study' };
  mockReader.props = null;
  jest.clearAllMocks();
  setLogger({ error: () => {} });
  setHttpClient({
    get: async (url: string) => {
      calls.push({ method: 'GET', url });
      if (url.endsWith('/sources')) return { data: [book], headers: {} };
      if (url.endsWith('/file-url')) {
        linkCount += 1;
        return { data: { url: `/api/v1/notebook/book-files/book?exp=${linkCount}&sig=ab`, expiresAt: '2099-01-01T00:00:00Z' }, headers: {} };
      }
      if (url.endsWith('/highlights')) return { data: highlights, headers: {} };
      if (url.endsWith('/search')) {
        return { data: [{ chunkId: 'c9', pageNumber: 88, excerpt: 'the <b>heap</b> property holds' }], headers: {} };
      }
      if (url.includes('/pages/ds')) return { data: { id: 'ds', title: 'Data Structures', content: '[]', contentRevision: 5 }, headers: {} };
      return { data: {}, headers: {} };
    },
    post: async (url: string, body: any) => {
      calls.push({ method: 'POST', url, body });
      if (url.endsWith('/highlights')) return { data: { ...highlight('h2'), ...body, rects: body.rects }, headers: {} };
      if (url.endsWith('/append')) return { data: { id: 'ds', title: 'Data Structures', content: '[{"type":"bookQuote"}]', contentRevision: 6 }, headers: {} };
      if (url.endsWith('/cards')) return { data: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }], headers: {} };
      return { data: {}, headers: {} };
    },
    put: async (url: string, body: any) => {
      calls.push({ method: 'PUT', url, body });
      return { data: undefined, headers: {} };
    },
    patch: async (url: string, body: any) => {
      calls.push({ method: 'PATCH', url, body });
      return { data: { ...highlight('h1', 'Remember this'), ...body }, headers: {} };
    },
    delete: async (url: string) => {
      calls.push({ method: 'DELETE', url });
      return { data: undefined, headers: {} };
    },
  } as never);
});

let store = makeStore();

async function renderReader() {
  const view = await act(async () =>
    render(
      <Provider store={(store = makeStore())}>
        <BeyouThemeProvider>
          <NotebookBookScreen />
        </BeyouThemeProvider>
      </Provider>,
    ),
  );
  await waitFor(() => expect(mockReader.props).not.toBeNull());
  return view;
}

const press = async (testID: string, index = 0) => {
  await act(async () => {
    fireEvent.press(screen.getAllByTestId(testID)[index]);
  });
};

const fromReader = async (name: string, ...args: unknown[]) => {
  await act(async () => {
    await mockReader.props![name](...args);
  });
};

describe('NotebookBookScreen', () => {
  it('opens the book from its signed link at the page the person stopped on, and shows where they are', async () => {
    await renderReader();

    expect(mockReader.props!.fileUrl).toBe('http://localhost:8099/api/v1/notebook/book-files/book?exp=1&sig=ab');
    expect(mockReader.props!.initialPage).toBe(42);
    expect(screen.getByText('OSTEP')).toBeTruthy();
    // The highlights the server keeps are drawn on the pages.
    await waitFor(() => expect(mockReader.props!.highlights).toEqual([
      { id: 'h1', pageNumber: 12, rects: highlight('h1').rects, color: 'YELLOW', hasNote: true },
    ]));

    const labels = Array.from({ length: 300 }, (_, i) => (i < 10 ? ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'][i] : String(i - 9)));
    await fromReader('onDocumentLoaded', { pageCount: 300, outline: [], pageLabels: labels });
    await fromReader('onPageChange', 52);
    expect(screen.getByTestId('book-page-indicator')).toHaveTextContent('52 / 300 · printed p. 42');
  });

  it('opens at the page and passage a citation asked for', async () => {
    mockParams = { pageId: 'ds', sourceId: 'book', page: '214', flash: 'smallest key on top' };
    await renderReader();

    expect(mockReader.props!.initialPage).toBe(214);
    expect(mockReader.props!.goTo).toEqual({ page: 214, flashText: 'smallest key on top', nonce: expect.any(Number) });
  });

  it('saves where the person stopped when they leave', async () => {
    const view = await renderReader();
    await fromReader('onPageChange', 7);
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);

    await act(async () => view.unmount());
    expect(calls).toContainEqual({ method: 'PUT', url: '/notebook/sources/book/reading', body: { page: 7 } });
  });

  it('highlights a selection in a colour, cleaned for the server, and drops the selection', async () => {
    await renderReader();
    await fromReader('onSelection', selection);
    expect(screen.getByTestId('book-selection-bar')).toBeTruthy();

    await press('book-selection-color-GREEN');
    expect(calls).toContainEqual({
      method: 'POST',
      url: '/notebook/sources/book/highlights',
      body: {
        pageNumber: 12,
        rects: selection.rects,
        quote: 'A heap keeps the smallest key on top.',
        prefix: 'Before it. ',
        suffix: ' After it.',
        color: 'GREEN',
      },
    });
    expect(mockReader.handle.clearSelection).toHaveBeenCalled();
    expect(screen.queryByTestId('book-selection-bar')).toBeNull();
  });

  /** "Ask": back to the room's chat with the passage, through the hand-off slot. */
  it('hands the passage to the study room chat on Ask', async () => {
    await renderReader();
    await fromReader('onSelection', selection);
    await press('book-selection-ask');
    expect(mockRouter.back).toHaveBeenCalled();

    // Read last: renderHook mounts its own tree, which `screen` then points at.
    const slot = await renderHook(() => usePassageHandOff('ds'));
    expect(slot.result.current).toEqual({
      pageId: 'ds',
      passage: { sourceId: 'book', sourceTitle: 'OSTEP', pageNumber: 12, text: 'A heap keeps the smallest key on top.' },
      message: undefined,
      nonce: expect.any(Number),
    });
    takePassage(slot.result.current!.nonce);
  });

  it('hands a quick action over as a message in the reader\'s language', async () => {
    await renderReader();
    await fromReader('onSelection', selection);
    await press('book-selection-explain');

    const slot = await renderHook(() => usePassageHandOff('ds'));
    expect(slot.result.current?.message).toBe('Explain this passage so I understand it.');
    expect(slot.result.current?.passage.pageNumber).toBe(12);
    takePassage(slot.result.current!.nonce);
  });

  it('opens the study room when the reader was not opened from it', async () => {
    mockParams = { pageId: 'ds', sourceId: 'book' };
    await renderReader();
    await fromReader('onSelection', selection);
    await press('book-selection-ask');

    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: '/notebook-study', params: { id: 'ds' } });
    const slot = await renderHook(() => usePassageHandOff('ds'));
    takePassage(slot.result.current!.nonce);
  });

  it('quotes a selection into the notes and makes cards from it', async () => {
    await renderReader();
    await fromReader('onSelection', selection);
    await press('book-selection-notes');
    expect(calls).toContainEqual({
      method: 'POST',
      url: '/notebook/pages/ds/append',
      body: { bookQuote: { sourceId: 'book', pageNumber: 12, text: 'A heap keeps the smallest key on top.' } },
    });
    expect(notify.success).toHaveBeenCalledWith('Quote added to your notes.');
    expect(store.getState().notebook.pages.ds?.contentRevision).toBe(6);

    await fromReader('onSelection', selection);
    await press('book-selection-cards');
    expect(calls).toContainEqual({
      method: 'POST',
      url: '/notebook/ai/pages/ds/cards',
      body: { text: 'A heap keeps the smallest key on top.', count: 3 },
    });
  });

  it('edits and deletes a highlight pressed in the book', async () => {
    await renderReader();
    await waitFor(() => expect(mockReader.props!.highlights).toHaveLength(1));
    await fromReader('onHighlightPress', 'h1', { x: 0, y: 0, width: 10, height: 10 });
    expect(screen.getByTestId('book-highlight-sheet')).toBeTruthy();

    await press('book-highlight-color-PINK');
    expect(calls).toContainEqual({ method: 'PATCH', url: '/notebook/highlights/h1', body: { color: 'PINK' } });

    await act(async () => {
      fireEvent.changeText(screen.getByTestId('book-highlight-note'), 'A better note');
    });
    await press('book-highlight-note-save');
    expect(calls).toContainEqual({ method: 'PATCH', url: '/notebook/highlights/h1', body: { note: 'A better note' } });

    await press('book-highlight-delete');
    expect(calls).toContainEqual({ method: 'DELETE', url: '/notebook/highlights/h1' });
    await waitFor(() => expect(mockReader.props!.highlights).toHaveLength(0));
  });

  /** The link lasts hours: a reader that fails gets one fresh link, then says it failed. */
  it('asks for a fresh link once when the book fails to load, then shows the error with a retry', async () => {
    await renderReader();
    await fromReader('onError', 'LOAD_FAILED');
    expect(linkCount).toBe(2);
    expect(mockReader.props!.fileUrl).toContain('exp=2');

    await fromReader('onError', 'LOAD_FAILED');
    expect(screen.getByTestId('book-error')).toBeTruthy();
    await press('book-retry');
    expect(linkCount).toBe(3);
    await waitFor(() => expect(screen.queryByTestId('book-error')).toBeNull());
  });

  it('jumps to a search result and to a highlight from the list', async () => {
    await renderReader();
    await press('book-search');
    await act(async () => {
      fireEvent.changeText(screen.getByTestId('book-search-input'), 'heap');
    });
    await press('book-search-go');
    expect(calls).toContainEqual({ method: 'GET', url: '/notebook/sources/book/search' });
    await press('book-search-result');
    expect(mockReader.props!.goTo).toEqual({ page: 88, flashText: 'the heap property holds', nonce: expect.any(Number) });

    await press('book-highlights');
    await waitFor(() => expect(screen.getAllByTestId('book-highlights-item')).toHaveLength(1));
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Open in the book, p. 12'));
    });
    expect(mockReader.props!.goTo).toEqual({ page: 12, flashText: 'The smallest key sits on top.', nonce: expect.any(Number) });
  });

  it('says so when the source is not a book the server keeps', async () => {
    mockParams = { pageId: 'ds', sourceId: 'gone' };
    await act(async () => {
      render(
        <Provider store={makeStore()}>
          <BeyouThemeProvider>
            <NotebookBookScreen />
          </BeyouThemeProvider>
        </Provider>,
      );
    });
    await waitFor(() => expect(screen.getByTestId('book-missing')).toBeTruthy());
  });
});
