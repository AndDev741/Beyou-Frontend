import { hasNativeModule } from '../focus/nativeModule';

export type NotificationsModule = typeof import('expo-notifications');

/**
 * `expo-notifications` is a NATIVE module, loaded lazily and only after the binary is known to
 * carry it.
 *
 * Imported at the top of a file it is evaluated the moment that file's ROUTE loads, and on a
 * build compiled before the module was added that throws `Cannot find native module`, which
 * expo-router surfaces as a route module of `undefined` and the whole screen dies with
 * "Cannot read property 'ErrorBoundary' of undefined". That is what happened on the first device
 * test of F6. A missing notification is a quieter app; a missing route is a broken one, and
 * the two must not be the same failure. The rebuild is still required to actually get the alert
 * (RUNNING.md, prebuild --clean), this only makes its absence survivable.
 */
/**
 * The native modules `expo-notifications`' index pulls in at import time. Every one of them is
 * `requireNativeModule` at module scope, so the package cannot be required unless all of them are
 * in the binary, and Metro reports a missing one as a fatal error rather than throwing to us (see
 * `nativeModule.ts`). Checked up front instead.
 */
const REQUIRED_NATIVE = [
    'ExpoNotificationScheduler',
    'ExpoNotificationPermissionsModule',
    'ExpoNotificationChannelManager',
    'ExpoPushTokenManager',
];

let notificationsModule: NotificationsModule | null | undefined;

/** The package, or null on a binary that does not carry it. Asked once per app run. */
export function notifications(): NotificationsModule | null {
    if (notificationsModule !== undefined) return notificationsModule;
    if (!REQUIRED_NATIVE.every(hasNativeModule)) {
        notificationsModule = null;
        return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    notificationsModule = (require('expo-notifications') as NotificationsModule | undefined) ?? null;
    return notificationsModule;
}
