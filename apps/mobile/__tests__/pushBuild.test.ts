/**
 * Which build this is. Asking Firebase for a token in a build compiled without its file
 * throws, so the answer has to come from the build itself.
 */
const mockExtra: { value: unknown } = { value: undefined };
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return mockExtra.value === undefined ? { name: 'Beyou' } : { name: 'Beyou', extra: mockExtra.value };
    },
  },
}));

import { Platform } from 'react-native';
import { isPushBuilt } from '../src/push/pushBuild';

const realOS = Platform.OS;
const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });

afterEach(() => {
  setOS(realOS);
  mockExtra.value = undefined;
});

it('is true on an Android build compiled with the Firebase file', () => {
  setOS('android');
  mockExtra.value = { pushBuilt: true };

  expect(isPushBuilt()).toBe(true);
});

it('is false on an Android build without the flag', () => {
  setOS('android');

  expect(isPushBuilt()).toBe(false);
  mockExtra.value = { feedbackEmail: 'someone@example.com' };
  expect(isPushBuilt()).toBe(false);
  mockExtra.value = { pushBuilt: 'true' };
  expect(isPushBuilt()).toBe(false);
});

it('is false on iOS whatever the flag says', () => {
  setOS('ios');
  mockExtra.value = { pushBuilt: true };

  expect(isPushBuilt()).toBe(false);
});
