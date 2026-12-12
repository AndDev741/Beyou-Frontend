import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';
import { withEntitlementsPlist, type ConfigPlugin } from 'expo/config-plugins';

/**
 * app.json stays the source of truth; this only adds what app.json cannot say.
 *
 * 1. Google sign-in on iOS needs the iOS OAuth client's REVERSED id registered as a URL
 *    scheme (com.googleusercontent.apps.<id>), which Google's native SDK answers on after
 *    the browser step. It comes from EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID, the same value
 *    `src/auth/googleSession.ts` passes to GoogleSignin.configure as iosClientId. Without
 *    it the plugin is left exactly as app.json has it (no URL scheme) and the iOS login
 *    screen shows no Google button: see `isGoogleSignInAvailable`.
 *
 * 2. expo-notifications writes the `aps-environment` entitlement on every iOS build. On iOS
 *    the app only schedules LOCAL notifications (the Pomodoro's end), which need no
 *    entitlement, and keeping it would make the App ID need the Push Notifications
 *    capability for nothing. Removed here; delete this when remote push reaches iOS.
 *
 * 3. Phone notifications for the assistant come through Firebase, and an Android build can
 *    only receive them when Firebase's `google-services.json` sits beside this file. It holds
 *    public identifiers and may be committed; the service account key belongs to the server and
 *    never comes near this repo. While the file is absent NOTHING below is added: asking
 *    Firebase for a token in a build compiled without it throws, so the app has to know which
 *    build it is. `extra.pushBuilt` is how it knows (`src/push/pushBuild.ts`), and with the flag
 *    unset the switch is not drawn. With the file present the build gets it, the flag, and the
 *    expo-notifications plugin with the small icon and the channel the server names.
 *
 * The first two never touch Android, and the third does nothing until the file exists, so the
 * Play release workflow builds what it always did.
 */
const GOOGLE_PLUGIN = '@react-native-google-signin/google-signin';
const NOTIFICATIONS_PLUGIN = 'expo-notifications';

/** Firebase's client file for the Android app `com.beyou.mobile`. */
export const GOOGLE_SERVICES_FILE = 'google-services.json';

/** The channel the server puts the assistant's notifications on (`PushService.CHANNEL`). */
export const ASSISTANT_PUSH_CHANNEL = 'assistant';

/** The same blue as `primaryColor` in app.json, which a config file cannot import. */
const NOTIFICATION_TINT = '#1D6BF3';

/** Whether this checkout can build an app that receives notifications. */
export function hasGoogleServices(dir: string = __dirname): boolean {
  return existsSync(join(dir, GOOGLE_SERVICES_FILE));
}

const pluginName = (plugin: unknown): unknown => (Array.isArray(plugin) ? plugin[0] : plugin);

/** Adds what a build needs to receive notifications. Called only when the Firebase file exists. */
export function withAssistantPush(config: ExpoConfig): ExpoConfig {
  const plugins = (config.plugins ?? []).filter((plugin) => pluginName(plugin) !== NOTIFICATIONS_PLUGIN);
  return {
    ...config,
    android: { ...config.android, googleServicesFile: `./${GOOGLE_SERVICES_FILE}` },
    extra: { ...config.extra, pushBuilt: true },
    plugins: [
      ...plugins,
      [
        NOTIFICATIONS_PLUGIN,
        { icon: './assets/notification-icon.png', color: NOTIFICATION_TINT, defaultChannel: ASSISTANT_PUSH_CHANNEL },
      ],
    ] as NonNullable<ExpoConfig['plugins']>,
  };
}

export function reversedClientId(clientId: string): string {
  // "1234-abc.apps.googleusercontent.com" -> "com.googleusercontent.apps.1234-abc"
  return clientId.trim().split('.').reverse().join('.');
}

export const withoutPushEntitlement: ConfigPlugin = (config) =>
  withEntitlementsPlist(config, (c) => {
    delete c.modResults['aps-environment'];
    return c;
  });

export default ({ config }: ConfigContext): ExpoConfig => {
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  const plugins = (config.plugins ?? []).map((plugin) =>
    iosClientId && plugin === GOOGLE_PLUGIN
      ? [GOOGLE_PLUGIN, { iosUrlScheme: reversedClientId(iosClientId) }]
      : plugin,
  ) as NonNullable<ExpoConfig['plugins']>;
  const base: ExpoConfig = { ...(config as ExpoConfig), plugins };
  return withoutPushEntitlement(hasGoogleServices() ? withAssistantPush(base) : base);
};
