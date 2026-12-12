import { notifications } from '../lib/notificationsModule';

/**
 * Everything the app asks of the phone's notification system for the assistant, in one place
 * and failing soft. A phone that refuses any of it is a phone without notifications, never a
 * broken screen.
 */

/** The channel the server names on every message (`PushService.CHANNEL`). */
export const ASSISTANT_CHANNEL = 'assistant';

/** What a notification from the server carries besides its words. */
export const PUSH_KIND_NOTE = 'ASSISTANT_NOTE';
export const PUSH_KIND_WAITING = 'APPROVALS_WAITING';

export type PushPermission = 'granted' | 'askable' | 'blocked';

/**
 * Android shows nothing from a channel that does not exist, and on Android 13 the permission
 * sheet itself only appears once the app has a channel. So this runs before the permission is
 * asked for. Calling it again renames the channel, which is how a language change reaches it.
 */
export async function ensureAssistantChannel(name: string): Promise<void> {
  const Notifications = notifications();
  if (!Notifications) return;
  try {
    await Notifications.setNotificationChannelAsync(ASSISTANT_CHANNEL, {
      name,
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  } catch {
    /* the server's messages then land on the system's fallback channel */
  }
}

export async function pushPermission(): Promise<PushPermission> {
  const Notifications = notifications();
  if (!Notifications) return 'blocked';
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return 'granted';
    return current.canAskAgain ? 'askable' : 'blocked';
  } catch {
    return 'blocked';
  }
}

/** Shows the system's sheet. Only ever called from the person's own tap on the switch. */
export async function askPushPermission(): Promise<boolean> {
  const Notifications = notifications();
  if (!Notifications) return false;
  try {
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** The token Firebase gave this install, or null when it cannot be had right now. */
export async function deviceToken(): Promise<string | null> {
  const Notifications = notifications();
  if (!Notifications) return null;
  try {
    const token = await Notifications.getDevicePushTokenAsync();
    return typeof token.data === 'string' && token.data.length > 0 ? token.data : null;
  } catch {
    return null;
  }
}

/**
 * Deletes this install's token at Firebase. After it, a message sent to the old token is
 * refused as unregistered, which is what makes the server drop the row even when the phone
 * could not tell the server itself.
 */
export async function dropDeviceToken(): Promise<boolean> {
  const Notifications = notifications();
  if (!Notifications) return false;
  try {
    await Notifications.unregisterForNotificationsAsync();
    return true;
  } catch {
    return false;
  }
}

/** Firebase replaces a token now and then. Returns the unsubscribe. */
export function onDeviceTokenChange(handler: (token: string) => void): () => void {
  const Notifications = notifications();
  if (!Notifications) return () => {};
  try {
    const subscription = Notifications.addPushTokenListener((token) => {
      if (typeof token.data === 'string' && token.data.length > 0) handler(token.data);
    });
    return () => subscription.remove();
  } catch {
    return () => {};
  }
}

export type PushTap = { id: string; data: Record<string, unknown> };

const asTap = (response: unknown): PushTap | null => {
  const request = (response as { notification?: { request?: { identifier?: unknown; content?: { data?: unknown } } } } | null)
    ?.notification?.request;
  const data = request?.content?.data;
  if (!data || typeof data !== 'object') return null;
  return { id: typeof request?.identifier === 'string' ? request.identifier : '', data: data as Record<string, unknown> };
};

/** A notification tapped while the app was running or in the background. Returns the unsubscribe. */
export function onPushTap(handler: (tap: PushTap) => void): () => void {
  const Notifications = notifications();
  if (!Notifications) return () => {};
  try {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const tap = asTap(response);
      if (tap) handler(tap);
    });
    return () => subscription.remove();
  } catch {
    return () => {};
  }
}

/** The notification whose tap started the app, handed over once. */
export function takeLaunchTap(): PushTap | null {
  const Notifications = notifications();
  if (!Notifications) return null;
  try {
    const tap = asTap(Notifications.getLastNotificationResponse());
    if (tap) Notifications.clearLastNotificationResponse();
    return tap;
  } catch {
    return null;
  }
}

let handlerSet = false;

/**
 * With the app in front, Android shows nothing unless the app says so. The assistant's two
 * notifications are shown, quietly. Everything else keeps the answer it had before this
 * existed, which is "not shown": the pomodoro's end is on screen already when the app is.
 */
export function showAssistantPushInForeground(): void {
  if (handlerSet) return;
  const Notifications = notifications();
  if (!Notifications) return;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async (notification) => {
        const kind = (notification.request.content.data as { kind?: unknown } | null | undefined)?.kind;
        const ours = kind === PUSH_KIND_NOTE || kind === PUSH_KIND_WAITING;
        return {
          shouldShowBanner: ours,
          shouldShowList: ours,
          shouldPlaySound: false,
          shouldSetBadge: false,
        };
      },
    });
    handlerSet = true;
  } catch {
    /* a phone that refuses the handler shows nothing in the foreground, as before */
  }
}
