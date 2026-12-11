import {
  ApiError,
  SECOND_BRAIN_ANSWER_TIMEOUT_MS,
  SECOND_BRAIN_INSIGHT_TIMEOUT_MS,
  SECOND_BRAIN_REFILL_TIMEOUT_MS,
  SECOND_BRAIN_REVIEW_TIMEOUT_MS,
  answerSecondBrainQuestion,
  refillSecondBrainQuestions,
  refreshSecondBrainInsight,
  setHttpClient,
  setLogger,
  writeSecondBrainReview,
} from '@beyou/api';
import {
  AGENT_PASS_TIMEOUT_MS,
  APPROVAL_DECISION_TIMEOUT_MS,
  approveApproval,
  runAgentPass,
} from '@beyou/api/connections/connectionsApi';
import type { TFunction } from 'i18next';
import { nativeHttpClient, setAccessToken, __setBaseUrl, setOnUnauthenticated, setRefreshHandler } from './nativeHttpClient';

describe('nativeHttpClient (base)', () => {
  beforeEach(() => {
    setAccessToken(null);
    __setBaseUrl('http://test.local/api/v1');
    global.fetch = jest.fn();
  });

  it('GET returns data + headers and sets Authorization + X-Client', async () => {
    setAccessToken('jwt-1');
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true, status: 200, headers: new Headers({ 'x-access-token': 'jwt-1' }),
      json: async () => [{ id: '1' }],
    });
    const res = await nativeHttpClient.get('/habit');
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('http://test.local/api/v1/habit');
    expect(init.headers['Authorization']).toBe('Bearer jwt-1');
    expect(init.headers['X-Client']).toBe('mobile');
    expect(res.data).toEqual([{ id: '1' }]);
  });

  it('serializes RequestConfig params into the query string', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true, status: 200, headers: new Headers(), json: async () => ({}),
    });
    await nativeHttpClient.get('/routine/snapshot', { params: { date: '2026-06-14' } });
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toBe('http://test.local/api/v1/routine/snapshot?date=2026-06-14');
  });

  it('throws ApiError(status,data) on non-2xx', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false, status: 500, headers: new Headers(), json: async () => ({ message: 'boom' }),
    });
    await expect(nativeHttpClient.get('/habit')).rejects.toBeInstanceOf(ApiError);
  });
});

describe('nativeHttpClient (refresh)', () => {
  beforeEach(() => { setAccessToken('old'); __setBaseUrl('http://test.local/api/v1'); setRefreshHandler(null); setOnUnauthenticated(null); global.fetch = jest.fn(); });

  it('on 401 refreshes once and retries the original request', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({ ok: false, status: 401, headers: new Headers(), json: async () => ({}) }) // original
      .mockResolvedValueOnce({ ok: true, status: 200, headers: new Headers(), json: async () => ({ ok: true }) }); // retry
    setRefreshHandler(async () => { setAccessToken('new'); return true; });

    const res = await nativeHttpClient.get('/habit');
    expect(res.data).toEqual({ ok: true });
    const retryInit = (global.fetch as jest.Mock).mock.calls[1][1];
    expect(retryInit.headers['Authorization']).toBe('Bearer new');
  });

  it('concurrent 401s share a single refresh', async () => {
    let refreshCount = 0;
    setRefreshHandler(async () => { refreshCount++; setAccessToken('new'); return true; });
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({ ok: false, status: 401, headers: new Headers(), json: async () => ({}) })
      .mockResolvedValueOnce({ ok: false, status: 401, headers: new Headers(), json: async () => ({}) })
      .mockResolvedValue({ ok: true, status: 200, headers: new Headers(), json: async () => ({}) });
    await Promise.all([nativeHttpClient.get('/a'), nativeHttpClient.get('/b')]);
    expect(refreshCount).toBe(1);
  });

  it('on refresh failure calls onUnauthenticated and rejects', async () => {
    const onUnauth = jest.fn();
    setOnUnauthenticated(onUnauth);
    setRefreshHandler(async () => false);
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 401, headers: new Headers(), json: async () => ({}) });
    await expect(nativeHttpClient.get('/habit')).rejects.toBeInstanceOf(ApiError);
    expect(onUnauth).toHaveBeenCalled();
  });
});

describe('nativeHttpClient (timeout + transport errors)', () => {
  beforeEach(() => { setAccessToken(null); __setBaseUrl('http://test.local/api/v1'); });
  afterEach(() => { jest.useRealTimers(); });

  it('aborts and throws ApiError(0) when the request exceeds the timeout', async () => {
    jest.useFakeTimers();
    // A fetch that never resolves on its own — it only rejects when the signal aborts.
    global.fetch = jest.fn((_url: string, init: { signal: AbortSignal }) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () =>
          reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })),
        );
      }),
    ) as unknown as typeof fetch;

    const p = nativeHttpClient.post('/slow', {}, { timeout: 1000 });
    const assertion = expect(p).rejects.toMatchObject({ status: 0 });
    jest.advanceTimersByTime(1000);
    await assertion;
  });

  it('wraps a transport failure (unreachable host) as ApiError(0)', async () => {
    global.fetch = jest.fn().mockRejectedValueOnce(new TypeError('Network request failed')) as unknown as typeof fetch;
    await expect(nativeHttpClient.get('/x')).rejects.toBeInstanceOf(ApiError);
  });
});

/**
 * The report these pin. On the phone "Sua vida agora" answered with an error and no overview,
 * and the overview was there on the next visit. The client gave up on every request after its
 * 20 second default, the server takes up to 90 to write an overview, so the request died and
 * the server wrote it anyway.
 *
 * The rule since: a call that waits on a model passes its own timeout, and this client waits
 * that long. The first half is the client's, the second half is each call's, and both are
 * tested here because the bug needed only one of them to be missing.
 */
describe('nativeHttpClient (a call that waits on a model)', () => {
  /** A fetch that stays out until the test answers it, and rejects when the client aborts. */
  type Pending = { url: string; method: string; aborted: boolean; answer: (data: unknown) => void };
  let pending: Pending[];

  const DEFAULT_MS = 20_000;

  beforeEach(() => {
    jest.useFakeTimers();
    setAccessToken(null);
    __setBaseUrl('http://test.local/api/v1');
    setLogger({ error: () => {} });
    pending = [];
    global.fetch = jest.fn((url: string, init: { method: string; signal: AbortSignal }) =>
      new Promise((resolve, reject) => {
        const request: Pending = {
          url,
          method: init.method,
          aborted: false,
          answer: (data) => resolve({ ok: true, status: 200, headers: new Headers(), json: async () => data }),
        };
        init.signal.addEventListener('abort', () => {
          request.aborted = true;
          reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
        });
        pending.push(request);
      }),
    ) as unknown as typeof fetch;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('honours a per-call timeout longer than its default', async () => {
    const call = nativeHttpClient.post('/second-brain/insight/refresh', undefined, { timeout: 100_000 });

    // Where every request used to die.
    await jest.advanceTimersByTimeAsync(DEFAULT_MS);
    expect(pending[0].aborted).toBe(false);

    // Still waiting a second before its own limit, which is when the server answers.
    await jest.advanceTimersByTimeAsync(100_000 - DEFAULT_MS - 1_000);
    expect(pending[0].aborted).toBe(false);
    pending[0].answer({ text: 'You kept most of the week.' });

    await expect(call).resolves.toMatchObject({ data: { text: 'You kept most of the week.' } });
  });

  it('gives up when the longer timeout itself runs out, and says how long it waited', async () => {
    const call = nativeHttpClient.post('/second-brain/insight/refresh', undefined, { timeout: 100_000 });
    const failure = expect(call).rejects.toMatchObject({ status: 0, message: 'Request timed out after 100000ms' });

    await jest.advanceTimersByTimeAsync(100_000);

    await failure;
    expect(pending[0].aborted).toBe(true);
  });

  it('keeps its 20 second default for a call that names no timeout', async () => {
    const call = nativeHttpClient.get('/second-brain');
    const failure = expect(call).rejects.toMatchObject({ status: 0, message: 'Request timed out after 20000ms' });

    await jest.advanceTimersByTimeAsync(DEFAULT_MS - 1);
    expect(pending[0].aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);

    await failure;
  });

  /**
   * The calls that can outlast the default, sent through this client as the app sends them:
   * the four Second Brain calls that can end in a model call, approving something the
   * assistant queued (the server runs it at Google before it answers) and the assistant's
   * pass on demand. Each has to outlive the default and stop at its own constant
   * (`packages/api/src/secondBrain/secondBrainApi.ts`,
   * `packages/api/src/connections/connectionsApi.ts`). A new call of this kind belongs in
   * this table.
   */
  describe('through the shared API', () => {
    const t = ((key: string) => key) as unknown as TFunction;

    beforeEach(() => {
      setHttpClient(nativeHttpClient);
    });

    const calls: [string, number, string, () => Promise<{ success?: unknown; error?: unknown }>][] = [
      ['the overview', SECOND_BRAIN_INSIGHT_TIMEOUT_MS, '/second-brain/insight/refresh', () => refreshSecondBrainInsight(t)],
      ['the weekly review', SECOND_BRAIN_REVIEW_TIMEOUT_MS, '/second-brain/reviews/write', () => writeSecondBrainReview(t)],
      ['the question refill', SECOND_BRAIN_REFILL_TIMEOUT_MS, '/second-brain/questions/refill', () => refillSecondBrainQuestions(t)],
      ['an answer', SECOND_BRAIN_ANSWER_TIMEOUT_MS, '/second-brain/questions/q1/answer', () => answerSecondBrainQuestion('q1', 'Fine', t)],
      ['an approval', APPROVAL_DECISION_TIMEOUT_MS, '/agent/approvals/a1/approve', () => approveApproval('a1', t)],
      ["the assistant's pass", AGENT_PASS_TIMEOUT_MS, '/agent/proactive/run', () => runAgentPass(t)],
    ];

    it.each(calls)('%s is still out after the default and answers when the server does', async (_name, limit, path, send) => {
      expect(limit).toBeGreaterThan(DEFAULT_MS);
      const call = send();

      await jest.advanceTimersByTimeAsync(limit - 1);
      expect(pending).toHaveLength(1);
      expect(pending[0]).toMatchObject({ url: `http://test.local/api/v1${path}`, method: 'POST', aborted: false });
      pending[0].answer({ id: 'from-the-server' });

      await expect(call).resolves.toEqual({ success: { id: 'from-the-server' } });
    });

    it.each(calls)('%s stops at its own limit and comes back as an error, never a throw', async (_name, limit, _path, send) => {
      const call = send();

      await jest.advanceTimersByTimeAsync(limit);

      const result = await call;
      expect(pending[0].aborted).toBe(true);
      expect(result.success).toBeUndefined();
      expect(result.error).toBeTruthy();
    });
  });
});
