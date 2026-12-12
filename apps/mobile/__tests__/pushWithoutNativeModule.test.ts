/**
 * A binary compiled before `expo-notifications` was added. Requiring the package there is a
 * fatal error that no try/catch sees (`nativeModule.ts`), so nothing in the push layer may
 * require it, and every call must still answer.
 */
jest.mock('../src/focus/nativeModule', () => ({ hasNativeModule: () => false }));
jest.mock('expo-notifications', () => {
  throw new Error('required on a binary without the native module');
});

import {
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

it('answers everything without touching the package', async () => {
  await expect(ensureAssistantChannel('Assistant')).resolves.toBeUndefined();
  expect(await pushPermission()).toBe('blocked');
  expect(await askPushPermission()).toBe(false);
  expect(await deviceToken()).toBeNull();
  expect(await dropDeviceToken()).toBe(false);
  expect(takeLaunchTap()).toBeNull();
  expect(() => showAssistantPushInForeground()).not.toThrow();
  expect(() => onPushTap(jest.fn())()).not.toThrow();
  expect(() => onDeviceTokenChange(jest.fn())()).not.toThrow();
});
