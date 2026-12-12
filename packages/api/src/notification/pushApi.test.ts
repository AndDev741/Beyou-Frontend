import { describe, it, expect, beforeEach, vi } from 'vitest';
import { forgetPushDevice, getPushStatus, registerPushDevice } from './pushApi';
import { setHttpClient, ApiError } from '../httpClient';
import { setLogger } from '../logger';

const get = vi.fn();
const post = vi.fn();
const put = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  setLogger({ error: vi.fn() });
  setHttpClient({ get, post, put, delete: vi.fn(), patch: vi.fn() });
});

describe('getPushStatus', () => {
  it('reads whether the server can send', async () => {
    get.mockResolvedValue({ data: { available: true }, headers: {} });

    expect(await getPushStatus()).toEqual({ data: { available: true } });
    expect(get).toHaveBeenCalledWith('/notification/push');
  });

  it('reads anything that is not a plain yes as no', async () => {
    get.mockResolvedValue({ data: {}, headers: {} });
    expect(await getPushStatus()).toEqual({ data: { available: false } });

    get.mockResolvedValue({ data: undefined, headers: {} });
    expect(await getPushStatus()).toEqual({ data: { available: false } });
  });

  it('reports a server older than the feature as an error, without throwing', async () => {
    get.mockRejectedValue(new ApiError(404, { errorKey: 'NOT_FOUND' }));

    const result = await getPushStatus();

    expect(result.data).toBeUndefined();
    expect(result.error?.errorKey).toBe('NOT_FOUND');
  });
});

describe('registerPushDevice', () => {
  it('hands the token and the platform over', async () => {
    put.mockResolvedValue({ data: undefined, headers: {} });

    expect(await registerPushDevice('fcm-token', 'ANDROID')).toEqual({});
    expect(put).toHaveBeenCalledWith('/notification/push/device', { token: 'fcm-token', platform: 'ANDROID' });
  });

  it('reports a refusal', async () => {
    put.mockRejectedValue(new ApiError(400, { errorKey: 'INVALID_REQUEST' }));

    expect((await registerPushDevice('', 'ANDROID')).error?.errorKey).toBe('INVALID_REQUEST');
  });

  it('survives a transport failure without throwing at the screen', async () => {
    put.mockRejectedValue(new Error('offline'));

    await expect(registerPushDevice('fcm-token', 'ANDROID')).resolves.toEqual({ error: { errorKey: 'UnexpectedError' } });
  });
});

describe('forgetPushDevice', () => {
  it('posts the token to the forget route', async () => {
    post.mockResolvedValue({ data: undefined, headers: {} });

    expect(await forgetPushDevice('fcm-token')).toEqual({});
    expect(post).toHaveBeenCalledWith('/notification/push/device/forget', { token: 'fcm-token' });
  });

  it('reports a dead session so the caller can keep the token for later', async () => {
    post.mockRejectedValue(new ApiError(401, undefined));

    expect((await forgetPushDevice('fcm-token')).error).toBeDefined();
  });
});
