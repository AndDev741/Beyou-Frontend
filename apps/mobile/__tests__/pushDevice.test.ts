/**
 * The thin layer over the phone's notification system. Every call here fails soft: a phone
 * that refuses any of it is a phone without notifications, never a broken screen.
 */
jest.mock('../src/focus/nativeModule', () => ({ hasNativeModule: () => true }));

const mockSetChannel = jest.fn((..._args: unknown[]) => Promise.resolve());
const mockGetPermissions = jest.fn();
const mockRequestPermissions = jest.fn();
const mockGetToken = jest.fn();
const mockUnregister = jest.fn();
const mockRemoveToken = jest.fn();
const mockRemoveTap = jest.fn();
const mockLastResponse = jest.fn();
const mockClearLast = jest.fn();
const mockSetHandler = jest.fn();
let mockTokenListener: ((token: { type: string; data: unknown }) => void) | null = null;
let mockTapListener: ((response: unknown) => void) | null = null;

jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3, HIGH: 4 },
  setNotificationChannelAsync: (...args: unknown[]) => mockSetChannel(...args),
  getPermissionsAsync: () => mockGetPermissions(),
  requestPermissionsAsync: () => mockRequestPermissions(),
  getDevicePushTokenAsync: () => mockGetToken(),
  unregisterForNotificationsAsync: () => mockUnregister(),
  addPushTokenListener: (listener: (token: { type: string; data: unknown }) => void) => {
    mockTokenListener = listener;
    return { remove: mockRemoveToken };
  },
  addNotificationResponseReceivedListener: (listener: (response: unknown) => void) => {
    mockTapListener = listener;
    return { remove: mockRemoveTap };
  },
  getLastNotificationResponse: () => mockLastResponse(),
  clearLastNotificationResponse: () => mockClearLast(),
  setNotificationHandler: (handler: unknown) => mockSetHandler(handler),
}));

import {
  ASSISTANT_CHANNEL,
  askPushPermission,
  deviceToken,
  dropDeviceToken,
  ensureAssistantChannel,
  onDeviceTokenChange,
  onPushTap,
  pushPermission,
  showAssistantPushInForeground,
  takeLaunchTap,
} from '../src/push/pushDevice';

const response = (data: unknown, identifier = '0:123') => ({
  actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
  notification: { date: 1, request: { identifier, content: { title: 'Beyou', data }, trigger: { type: 'push' } } },
});

beforeEach(() => {
  jest.clearAllMocks();
  mockTokenListener = null;
  mockTapListener = null;
});

describe('the channel', () => {
  it('is the one the server names, at default importance', async () => {
    await ensureAssistantChannel('Assistente');

    expect(ASSISTANT_CHANNEL).toBe('assistant');
    expect(mockSetChannel).toHaveBeenCalledWith('assistant', { name: 'Assistente', importance: 3 });
  });

  it('is not in the way when the phone refuses it', async () => {
    mockSetChannel.mockRejectedValueOnce(new Error('no channels here'));

    await expect(ensureAssistantChannel('Assistant')).resolves.toBeUndefined();
  });
});

describe('the permission', () => {
  it('reads granted, askable and blocked', async () => {
    mockGetPermissions.mockResolvedValueOnce({ granted: true, canAskAgain: true });
    expect(await pushPermission()).toBe('granted');

    mockGetPermissions.mockResolvedValueOnce({ granted: false, canAskAgain: true });
    expect(await pushPermission()).toBe('askable');

    mockGetPermissions.mockResolvedValueOnce({ granted: false, canAskAgain: false });
    expect(await pushPermission()).toBe('blocked');
  });

  it('reads a phone that cannot say as blocked', async () => {
    mockGetPermissions.mockRejectedValueOnce(new Error('boom'));

    expect(await pushPermission()).toBe('blocked');
  });

  it('answers what the person answered', async () => {
    mockRequestPermissions.mockResolvedValueOnce({ granted: true });
    expect(await askPushPermission()).toBe(true);

    mockRequestPermissions.mockResolvedValueOnce({ granted: false });
    expect(await askPushPermission()).toBe(false);

    mockRequestPermissions.mockRejectedValueOnce(new Error('boom'));
    expect(await askPushPermission()).toBe(false);
  });
});

describe('the token', () => {
  it('is the string Firebase gave this install', async () => {
    mockGetToken.mockResolvedValue({ type: 'android', data: 'fcm-token' });

    expect(await deviceToken()).toBe('fcm-token');
  });

  it('is null in a build Firebase was never set up in', async () => {
    mockGetToken.mockRejectedValue(new Error('Default FirebaseApp is not initialized'));

    expect(await deviceToken()).toBeNull();
  });

  it('is null for anything that is not a string', async () => {
    mockGetToken.mockResolvedValue({ type: 'web', data: { endpoint: 'https://example.com' } });
    expect(await deviceToken()).toBeNull();

    mockGetToken.mockResolvedValue({ type: 'android', data: '' });
    expect(await deviceToken()).toBeNull();
  });

  it('says whether it could be deleted', async () => {
    mockUnregister.mockResolvedValueOnce(undefined);
    expect(await dropDeviceToken()).toBe(true);

    mockUnregister.mockRejectedValueOnce(new Error('offline'));
    expect(await dropDeviceToken()).toBe(false);
  });

  it('hands over a replaced token and stops when told', () => {
    const heard = jest.fn();
    const stop = onDeviceTokenChange(heard);

    mockTokenListener?.({ type: 'android', data: 'fcm-token-2' });
    mockTokenListener?.({ type: 'android', data: '' });

    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard).toHaveBeenCalledWith('fcm-token-2');
    stop();
    expect(mockRemoveToken).toHaveBeenCalledTimes(1);
  });
});

describe('a tap', () => {
  it('carries the id and the data of the notification', () => {
    const heard = jest.fn();
    const stop = onPushTap(heard);

    mockTapListener?.(response({ kind: 'APPROVALS_WAITING', 'google.message_id': '0:123' }));

    expect(heard).toHaveBeenCalledWith({ id: '0:123', data: { kind: 'APPROVALS_WAITING', 'google.message_id': '0:123' } });
    stop();
    expect(mockRemoveTap).toHaveBeenCalledTimes(1);
  });

  it('is dropped when it carries no data', () => {
    const heard = jest.fn();
    onPushTap(heard);

    mockTapListener?.(response(null));
    mockTapListener?.({});

    expect(heard).not.toHaveBeenCalled();
  });

  it('that started the app is handed over once', () => {
    mockLastResponse.mockReturnValue(response({ kind: 'ASSISTANT_NOTE', chatId: 'c1' }, '0:9'));

    expect(takeLaunchTap()).toEqual({ id: '0:9', data: { kind: 'ASSISTANT_NOTE', chatId: 'c1' } });
    expect(mockClearLast).toHaveBeenCalledTimes(1);
  });

  it('that started the app is null when the app was opened another way', () => {
    mockLastResponse.mockReturnValue(null);

    expect(takeLaunchTap()).toBeNull();
    expect(mockClearLast).not.toHaveBeenCalled();
  });
});

describe('with the app in front', () => {
  it('shows the assistant\'s notifications and leaves the others unshown', async () => {
    showAssistantPushInForeground();
    showAssistantPushInForeground();

    expect(mockSetHandler).toHaveBeenCalledTimes(1);
    const { handleNotification } = mockSetHandler.mock.calls[0][0] as {
      handleNotification: (notification: unknown) => Promise<Record<string, boolean>>;
    };
    const incoming = (data: unknown) => ({ request: { content: { data } } });

    for (const kind of ['ASSISTANT_NOTE', 'APPROVALS_WAITING']) {
      expect(await handleNotification(incoming({ kind }))).toEqual({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      });
    }
    // The pomodoro's end: the screen already says so when the app is in front.
    for (const data of [null, undefined, {}, { kind: 'SOMETHING_ELSE' }]) {
      expect(await handleNotification(incoming(data))).toEqual({
        shouldShowBanner: false,
        shouldShowList: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
      });
    }
  });
});
