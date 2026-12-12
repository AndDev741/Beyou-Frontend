import { Platform } from 'react-native';
import Constants from 'expo-constants';

/**
 * Whether this build can receive notifications from the server.
 *
 * True only on Android, and only when the build was compiled with Firebase's client file
 * (`app.config.ts` sets `extra.pushBuilt` when `google-services.json` exists). Asking Firebase
 * for a token in a build without it throws, so every entry point asks this first and a build
 * without push draws no switch and registers nothing.
 *
 * iOS is out for now: the build carries no push entitlement, and Firebase would need Apple's
 * key before it could reach an iPhone.
 */
export function isPushBuilt(): boolean {
  if (Platform.OS !== 'android') return false;
  return (Constants.expoConfig?.extra as { pushBuilt?: unknown } | undefined)?.pushBuilt === true;
}
