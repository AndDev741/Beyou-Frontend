/**
 * A page's study room on the phone. The setup comes first on a room nobody set up; then the chat
 * (a question, the cited answer, saving it to the page, cards from it), the sources (a link, text,
 * a PDF from the phone, the switch for using one) and the studio (a summary to read, a quiz to
 * take). Each goes through the endpoint the web's room uses.
 * Boundary mocked = @beyou/api HttpClient + expo-router + notify + the document picker and the
 * native upload.
 */
jest.mock('../src/notify', () => ({ notify: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ id: 'ds' }),
}));

const mockPickDocument = jest.fn();
jest.mock('expo-document-picker', () => ({ getDocumentAsync: (...args: unknown[]) => mockPickDocument(...args) }));

const mockUpload = jest.fn();
jest.mock('../src/lib/uploadFile', () => ({ uploadFile: (...args: unknown[]) => mockUpload(...args) }));

import { Provider } from 'react-redux';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react-native';
import { setHttpClient, setLogger } from '@beyou/api';
import '../src/i18n';
import { makeStore } from '../src/store';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import { notify } from '../src/notify';
import { handOffPassage } from '../src/notebook/book/passageHandOff';
import NotebookStudyScreen from '../app/notebook-study';

const citation = { n: 1, kind: 'PAGE', sourceId: null, chunkId: null, pageId: 'ds', title: 'Your notes', pageNumber: null, excerpt: '' };
const message = (id: string, role: 'USER' | 'ASSISTANT', content: string) => ({
  id, role, content, citations: role === 'ASSISTANT' ? [citation] : [], createdAt: '2026-10-09T00:00:00Z',
});
const source = (id: string, enabled = true) => ({
  id, pageId: 'ds', pageTitle: 'Data Structures', inherited: false, kind: 'LINK', title: `Source ${id}`, url: 'https://example.com/x',
  status: 'READY', progress: 100, errorKey: null, enabled, pageCount: null, charCount: 100, createdAt: '2026-10-09T00:00:00Z',
});
/** A PDF source: `hasFile` when the server keeps it (a book), else one added before it kept files. */
const pdf = (id: string, hasFile: boolean, status = 'READY') => ({
  ...source(id), kind: 'PDF', title: `Book ${id}`, url: null, status, hasFile, fileSize: hasFile ? 1000 : null,
  fileSha256: null, readingPage: hasFile ? 42 : null, pageCount: 300,
});
const passage = { sourceId: 'book', sourceTitle: 'OSTEP', pageNumber: 214, text: 'A heap keeps the smallest key on top.' };

let configured = true;
/** Citations the next chat answer carries; the default cites the notes. */
let answerCitations: unknown[] | null = null;
/** Whether the next chat answer cites the notes; false is an answer from the tutor's own knowledge. */
let cited = true;
/** Whether the next chat answer comes with a diagram the tutor drew. */
let drawn = false;
const diagram = {
  v: 1,
  kind: 'SEQUENCE',
  title: 'TCP handshake',
  nodes: [
    { id: 'c', label: 'Client', detail: null, tone: 'ACCENT' },
    { id: 's', label: 'Server', detail: null, tone: 'NEUTRAL' },
  ],
  links: [
    { from: 'c', to: 's', label: 'SYN', dashed: false },
    { from: 's', to: 'c', label: 'SYN-ACK', dashed: true },
    { from: 'c', to: 's', label: 'ACK', dashed: false },
  ],
};
let store = makeStore();
let sources: Record<string, unknown>[] = [source('a')];
let calls: { method: string; url: string; body?: any }[] = [];

const room = () => ({
  page: { id: 'ds', title: 'Data Structures', icon: null },
  breadcrumb: [],
  overview: null,
  messages: [],
  outputs: [],
  sources,
  cardsTotal: 0,
  cardsDue: 0,
  setup: { goal: configured ? 'Pass the exam' : null, scope: 'PAGE', configuredAt: configured ? '2026-10-09T00:00:00Z' : null },
  scopes: [
    { scope: 'PAGE', pages: 1, words: 120 },
    { scope: 'SUBTREE', pages: 3, words: 400 },
    { scope: 'TOPIC', pages: 5, words: 900 },
  ],
  discovery: true,
});

beforeEach(() => {
  configured = true;
  answerCitations = null;
  cited = true;
  drawn = false;
  sources = [source('a')];
  calls = [];
  jest.clearAllMocks();
  setLogger({ error: () => {} });
  setHttpClient({
    get: async (url: string) => ({ data: url.endsWith('/sources') ? sources : url.endsWith('/study') ? room() : {}, headers: {} }),
    post: async (url: string, body: any) => {
      calls.push({ method: 'POST', url, body });
      if (url.endsWith('/chat')) {
        const plain = { ...message('a', 'ASSISTANT', 'A heap keeps the **smallest** key on top.'), ...(answerCitations ? { citations: answerCitations } : {}) };
        const answer = drawn ? { ...plain, diagram } : plain;
        return { data: { question: message('q', 'USER', body.message), answer: cited ? answer : { ...answer, citations: [] } }, headers: {} };
      }
      if (url.endsWith('/append') && body.diagram) {
        return { data: { id: 'ds', title: 'Data Structures', content: '[{"type":"diagram"}]', contentRevision: 4 }, headers: {} };
      }
      if (url.endsWith('/outputs')) {
        return {
          data: body.kind === 'QUIZ'
            ? { id: 'quiz', pageId: 'ds', kind: 'QUIZ', title: 'Data Structures', markdown: null, citations: [], questions: [{ index: 0, question: 'Root of a min-heap?', options: ['Smallest', 'Largest'] }], score: null, total: null, passedAt: null, createdAt: '2026-10-09T00:00:00Z' }
            : { id: 'sum', pageId: 'ds', kind: body.kind, title: 'Data Structures', markdown: '## Heaps\nThe root is the smallest.', citations: [], questions: null, score: null, total: null, passedAt: null, createdAt: '2026-10-09T00:00:00Z' },
          headers: {},
        };
      }
      if (url.endsWith('/quiz-result')) {
        return { data: { score: 1, total: 1, passed: true, answers: [{ index: 0, chosen: 0, correct: 0, right: true, explanation: 'The smallest key is on top.', citation: null }], xpEarned: 20, refreshUi: null }, headers: {} };
      }
      if (url.endsWith('/cards')) return { data: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }], headers: {} };
      if (url.endsWith('/sources/link')) {
        sources = [...sources, source('link')];
        return { data: source('link'), headers: {} };
      }
      if (url.endsWith('/sources/text')) {
        sources = [...sources, source('text')];
        return { data: source('text'), headers: {} };
      }
      if (url.endsWith('/complete')) return { data: pdf('failed', true, 'PENDING'), headers: {} };
      return { data: {}, headers: {} };
    },
    put: async (url: string, body: any) => {
      calls.push({ method: 'PUT', url, body });
      return { data: { goal: body.goal || null, scope: body.scope, configuredAt: '2026-10-09T00:00:00Z' }, headers: {} };
    },
    patch: async (url: string, body: any) => {
      calls.push({ method: 'PATCH', url, body });
      return { data: { ...sources[0], ...body }, headers: {} };
    },
    delete: async () => ({ data: undefined, headers: {} }),
  } as never);
});

async function renderRoom() {
  await act(async () => {
    render(
      <Provider store={(store = makeStore())}>
        <BeyouThemeProvider>
          <NotebookStudyScreen />
        </BeyouThemeProvider>
      </Provider>,
    );
  });
  await waitFor(() => expect(screen.queryByTestId('study-loading')).toBeNull());
}

const press = async (testID: string, index = 0) => {
  await act(async () => {
    fireEvent.press(screen.getAllByTestId(testID)[index]);
  });
};

const type = async (testID: string, text: string) => {
  await act(async () => {
    fireEvent.changeText(screen.getByTestId(testID), text);
  });
};

describe('NotebookStudyScreen', () => {
  it('opens on the setup when the room was never set up, and saves the goal and scope', async () => {
    configured = false;
    await renderRoom();

    expect(screen.getByTestId('study-setup')).toBeTruthy();
    await type('study-setup-goal', 'Pass the exam');
    await press('study-setup-scope-SUBTREE');
    await press('study-setup-save');

    expect(calls).toEqual([{ method: 'PUT', url: '/notebook/pages/ds/study/setup', body: { goal: 'Pass the exam', scope: 'SUBTREE' } }]);
    expect(screen.getByTestId('study-room')).toBeTruthy();
  });

  it('asks a question, shows the cited answer, saves it to the page and makes cards from it', async () => {
    await renderRoom();

    await type('study-input', 'What does a heap keep on top?');
    await press('study-send');
    expect(calls[0]).toEqual({ method: 'POST', url: '/notebook/ai/pages/ds/chat', body: { message: 'What does a heap keep on top?' } });
    expect(screen.getByText('smallest')).toBeTruthy();
    expect(screen.getByTestId('study-citations')).toBeTruthy();
    expect(screen.queryByTestId('study-answer-general')).toBeNull();

    await press('study-save-to-page');
    expect(calls[1]).toEqual({ method: 'POST', url: '/notebook/pages/ds/append', body: { markdown: 'A heap keeps the **smallest** key on top.' } });

    await press('study-make-cards');
    expect(calls[2]).toEqual({ method: 'POST', url: '/notebook/ai/pages/ds/cards', body: { text: 'A heap keeps the **smallest** key on top.', count: 3 } });
    expect(notify.success).toHaveBeenCalledWith('3 cards added to this page');
  });

  /**
   * The tutor drew a diagram with its answer: a card under the text, from the notes when the
   * answer cites them, saved to the page as a diagram block (the page lands in the store, so the
   * screen behind shows it), and full screen a tap away.
   */
  it('shows the diagram an answer drew and saves it to the page', async () => {
    drawn = true;
    await renderRoom();

    await type('study-input', 'Draw the TCP handshake');
    await press('study-send');

    expect(screen.getByTestId('study-diagram')).toBeTruthy();
    expect(screen.getByText('TCP handshake')).toBeTruthy();
    expect(screen.getByText('Sequence · 2 items')).toBeTruthy();
    expect(screen.getByTestId('study-diagram-from-notes')).toBeTruthy();
    expect(screen.getByTestId('study-diagram-art')).toBeTruthy();

    await press('study-diagram-save');
    expect(calls[1]).toEqual({ method: 'POST', url: '/notebook/pages/ds/append', body: { diagram } });
    expect(notify.success).toHaveBeenCalledWith('Saved to Data Structures');
    expect(store.getState().notebook.pages.ds?.contentRevision).toBe(4);

    await press('study-diagram-fullscreen');
    expect(screen.getByTestId('diagram-fullscreen')).toBeTruthy();
  });

  it('says a diagram drawn without the notes came from the AI', async () => {
    drawn = true;
    cited = false;
    await renderRoom();

    await type('study-input', 'Draw the TCP handshake');
    await press('study-send');

    expect(screen.getByTestId('study-diagram-from-ai')).toBeTruthy();
    expect(screen.queryByTestId('study-diagram-from-notes')).toBeNull();
  });

  it('draws no card under an answer without a diagram', async () => {
    await renderRoom();

    await type('study-input', 'What does a heap keep on top?');
    await press('study-send');

    expect(screen.getByTestId('study-answer')).toBeTruthy();
    expect(screen.queryByTestId('study-diagram')).toBeNull();
  });

  /** Nothing cited: the tutor answered from what it knows, and the answer says so. */
  it('tags an answer with no citations as the AI\'s own knowledge', async () => {
    cited = false;
    await renderRoom();

    await type('study-input', 'Give me a level test');
    await press('study-send');

    expect(screen.getByTestId('study-answer-general')).toBeTruthy();
    expect(screen.queryByTestId('study-citations')).toBeNull();
  });

  it('adds a link and some text as sources, and switches one off', async () => {
    await renderRoom();
    await press('study-tab-sources');

    await press('study-add-link');
    await type('study-link-input', 'example.com/heaps');
    await press('study-link-save');
    expect(calls[0]).toEqual({ method: 'POST', url: '/notebook/pages/ds/sources/link', body: { url: 'https://example.com/heaps' } });

    await press('study-add-text');
    await type('study-text-title', 'Lecture 7');
    await type('study-text-body', 'Heaps are trees.');
    await press('study-text-save');
    expect(calls[1]).toEqual({ method: 'POST', url: '/notebook/pages/ds/sources/text', body: { title: 'Lecture 7', text: 'Heaps are trees.' } });

    await waitFor(() => expect(screen.getAllByTestId('study-source')).toHaveLength(3));
    await act(async () => {
      fireEvent(screen.getAllByTestId('study-source-toggle')[0], 'valueChange', false);
    });
    expect(calls[2]).toEqual({ method: 'PATCH', url: '/notebook/sources/a', body: { enabled: false } });
  });

  it('uploads a PDF picked on the phone, and refuses one over the limit', async () => {
    mockUpload.mockResolvedValue({ success: source('pdf') });
    await renderRoom();
    await press('study-tab-sources');

    // 60 MB is the limit now that the server keeps the file: 40 MB goes, 70 MB does not.
    mockPickDocument.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///big.pdf', size: 70 * 1024 * 1024 }] });
    await press('study-add-pdf');
    expect(mockUpload).not.toHaveBeenCalled();
    expect(notify.error).toHaveBeenCalled();

    mockPickDocument.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///cache/3f2a.pdf', name: 'ostep.pdf', size: 2 * 1024 * 1024 }] });
    await press('study-add-pdf');
    expect(mockUpload).toHaveBeenCalledWith('/notebook/pages/ds/sources/pdf', 'file:///cache/3f2a.pdf', 'application/pdf', 'ostep.pdf');
  });

  it('makes a summary to read, and a quiz that is graded and pays', async () => {
    await renderRoom();
    await press('study-tab-studio');

    await press('study-make-SUMMARY');
    expect(calls[0]).toEqual({ method: 'POST', url: '/notebook/ai/pages/ds/outputs', body: { kind: 'SUMMARY' } });
    expect(screen.getByText('Heaps')).toBeTruthy();

    await press('study-make-QUIZ');
    await press('study-quiz-option-0-0');
    await press('study-quiz-submit');
    expect(calls[2]).toEqual({ method: 'POST', url: '/notebook/outputs/quiz/quiz-result', body: { answers: [0] } });
    expect(screen.getByTestId('study-quiz-result')).toBeTruthy();
    expect(screen.getByText('+20 XP for passing')).toBeTruthy();
  });

  /**
   * Source rows of PDFs: a book the server keeps opens in the reader at the page the person
   * stopped on, an old PDF gets its file attached (same 60 MB limit), a failed book is read again.
   */
  it('reads a stored book, attaches the file of an old PDF and retries a failed book', async () => {
    sources = [pdf('book', true), pdf('old', false), pdf('failed', true, 'FAILED')];
    mockUpload.mockResolvedValue({ success: pdf('old', true, 'PENDING') });
    await renderRoom();
    await press('study-tab-sources');

    expect(screen.getAllByTestId('study-source-read')).toHaveLength(1);
    await press('study-source-read');
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/notebook-book',
      params: { pageId: 'ds', sourceId: 'book', page: '42', from: 'study' },
    });

    mockPickDocument.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///huge.pdf', size: 61 * 1024 * 1024 }] });
    await press('study-source-attach');
    expect(mockUpload).not.toHaveBeenCalled();
    expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('60 MB'));

    mockPickDocument.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///cache/9c.pdf', name: 'ostep.pdf', size: 50 * 1024 * 1024 }] });
    await press('study-source-attach');
    expect(mockUpload).toHaveBeenCalledWith('/notebook/sources/old/file', 'file:///cache/9c.pdf', 'application/pdf', 'ostep.pdf');
    expect(notify.success).toHaveBeenCalled();

    await press('study-source-retry');
    expect(calls).toContainEqual({ method: 'POST', url: '/notebook/sources/failed/complete', body: {} });
  });

  /**
   * "Ask" in the reader: the room opens on the chat with the passage above the input, and the
   * next question carries it. The chip can be removed.
   */
  it('attaches a passage handed over by the reader and sends it with the next question', async () => {
    await renderRoom();
    await press('study-tab-sources');

    await act(async () => {
      handOffPassage('ds', passage);
    });
    expect(screen.getByTestId('study-chat')).toBeTruthy();
    expect(screen.getByTestId('study-passage-chip')).toBeTruthy();
    expect(screen.getByText('About p. 214')).toBeTruthy();

    await type('study-input', 'Why the smallest?');
    await press('study-send');
    expect(calls[0]).toEqual({
      method: 'POST',
      url: '/notebook/ai/pages/ds/chat',
      body: { message: 'Why the smallest?', passage: { sourceId: 'book', pageNumber: 214, text: passage.text } },
    });
    // Sent once: the chip is gone and the question shows the quote it was about.
    expect(screen.queryByTestId('study-passage-chip')).toBeNull();
    expect(screen.getByTestId('study-question-passage')).toBeTruthy();

    await act(async () => {
      handOffPassage('ds', passage);
    });
    await press('study-passage-remove');
    expect(screen.queryByTestId('study-passage-chip')).toBeNull();
  });

  it('sends a quick action at once with its passage, and ignores a hand-off for another page', async () => {
    await act(async () => {
      handOffPassage('other-page', passage);
    });
    await renderRoom();
    expect(calls).toHaveLength(0);
    expect(screen.queryByTestId('study-passage-chip')).toBeNull();

    await act(async () => {
      handOffPassage('ds', passage, 'Explain this passage so I understand it.');
    });
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toEqual({
      message: 'Explain this passage so I understand it.',
      passage: { sourceId: 'book', pageNumber: 214, text: passage.text },
    });
    expect(screen.queryByTestId('study-passage-chip')).toBeNull();
  });

  /** A cited page of a book the server keeps opens the reader there; other citations stay text. */
  it('opens the reader from a citation of a stored book', async () => {
    sources = [pdf('book', true), pdf('old', false)];
    answerCitations = [
      { n: 1, kind: 'SOURCE', sourceId: 'book', chunkId: 'c1', pageId: null, title: 'OSTEP', pageNumber: 214, excerpt: 'smallest key on top' },
      { n: 2, kind: 'SOURCE', sourceId: 'old', chunkId: 'c2', pageId: null, title: 'Old notes', pageNumber: 3, excerpt: 'x' },
      citation,
    ];
    await renderRoom();

    await type('study-input', 'What does a heap keep on top?');
    await press('study-send');
    expect(screen.getAllByTestId('study-citation-open')).toHaveLength(1);

    await press('study-citation-open');
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/notebook-book',
      params: { pageId: 'ds', sourceId: 'book', page: '214', flash: 'smallest key on top', from: 'study' },
    });
  });
});
