/**
 * app.config.ts only ever ADDS the Google iOS URL scheme. With no iOS client id the
 * plugin list must come out exactly as app.json wrote it, because the Android release
 * workflow builds from it and does not set the variable.
 */
import { existsSync } from 'node:fs';
import appConfig, { reversedClientId, withAssistantPush } from '../app.config';

// Whether Firebase's file is in the checkout must not decide what these cases see.
jest.mock('node:fs', () => ({ existsSync: jest.fn(() => false) }));
const fileExists = existsSync as jest.Mock;

const base = {
  name: 'Beyou',
  slug: 'beyou-mobile',
  plugins: ['expo-secure-store', '@react-native-google-signin/google-signin', ['expo-image-picker', {}]],
} as never;

afterEach(() => {
  delete process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  fileExists.mockReturnValue(false);
});

it('reverses the client id into the scheme Google returns to', () => {
  expect(reversedClientId('1234-abc.apps.googleusercontent.com')).toBe('com.googleusercontent.apps.1234-abc');
});

it('leaves the plugins untouched without an iOS client id', () => {
  expect(appConfig({ config: base } as never).plugins).toEqual((base as { plugins: unknown }).plugins);
});

it('gives the Google plugin its iosUrlScheme when the iOS client id is set', () => {
  process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = '1234-abc.apps.googleusercontent.com';

  const out = appConfig({ config: base } as never);

  expect(out.plugins).toEqual([
    'expo-secure-store',
    ['@react-native-google-signin/google-signin', { iosUrlScheme: 'com.googleusercontent.apps.1234-abc' }],
    ['expo-image-picker', {}],
  ]);
});

describe('phone notifications', () => {
  it('adds nothing while the Firebase file is absent', () => {
    const out = appConfig({ config: base } as never);

    expect(out.android?.googleServicesFile).toBeUndefined();
    expect(out.extra).toBeUndefined();
    expect(out.plugins).toEqual((base as { plugins: unknown }).plugins);
  });

  it('looks for the file beside the config', () => {
    appConfig({ config: base } as never);

    expect(fileExists).toHaveBeenCalledWith(expect.stringMatching(/apps[\\/]mobile[\\/]google-services\.json$/));
  });

  it('gives the build the file, the flag and the plugin once the file exists', () => {
    fileExists.mockReturnValue(true);

    const out = appConfig({ config: base } as never);

    expect(out.android?.googleServicesFile).toBe('./google-services.json');
    expect(out.extra).toEqual({ pushBuilt: true });
    expect(out.plugins).toEqual([
      ...(base as { plugins: unknown[] }).plugins,
      ['expo-notifications', { icon: './assets/notification-icon.png', color: '#1D6BF3', defaultChannel: 'assistant' }],
    ]);
  });

  it('keeps what the config already says about Android and its extras', () => {
    const out = withAssistantPush({
      name: 'Beyou',
      slug: 'beyou-mobile',
      android: { package: 'com.beyou.mobile' },
      extra: { feedbackEmail: 'someone@example.com' },
      plugins: ['expo-notifications', 'expo-router'],
    });

    expect(out.android).toEqual({ package: 'com.beyou.mobile', googleServicesFile: './google-services.json' });
    expect(out.extra).toEqual({ feedbackEmail: 'someone@example.com', pushBuilt: true });
    // A bare entry is replaced, never doubled.
    expect(out.plugins?.filter((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) === 'expo-notifications')).toHaveLength(1);
  });

  it('ships the icon the plugin is pointed at', () => {
    const { existsSync: realExists } = jest.requireActual('node:fs') as typeof import('node:fs');
    const { join } = jest.requireActual('node:path') as typeof import('node:path');

    expect(realExists(join(__dirname, '..', 'assets', 'notification-icon.png'))).toBe(true);
  });
});
