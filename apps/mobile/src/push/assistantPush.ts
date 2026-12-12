import { forgetPushDevice, registerPushDevice } from '@beyou/api/notification/pushApi';
import type { ApiErrorPayload } from '@beyou/api/apiError';
import { isPushBuilt } from './pushBuild';
import {
  askPushPermission,
  deviceToken,
  dropDeviceToken,
  ensureAssistantChannel,
  pushPermission,
} from './pushDevice';
import { loadLeftoverToken, loadPushToken, saveLeftoverToken, savePushToken } from './pushStore';

/**
 * The assistant's notifications on this phone: on, off, and kept true across restarts.
 *
 * "On" lives in two places that must agree. The phone keeps the token it registered
 * (`pushStore`), and the server keeps a row for that token. There is no account-wide switch:
 * a person with two phones answers on each.
 *
 * Every way out takes the phone off the account twice over. The server is told to forget the
 * token, and the token itself is deleted at Firebase, so a row the server could not be told
 * about dies on its next send. When neither worked (the phone was offline) the token is kept
 * as a leftover and taken back on the next start.
 */

type Listener = () => void;
const listeners = new Set<Listener>();
let on = false;

const setOn = (next: boolean): void => {
  if (on === next) return;
  on = next;
  [...listeners].forEach((listener) => listener());
};

/** Whether notifications are on for the signed-in account on this phone. */
export const isAssistantPushOn = (): boolean => on;

export const subscribeAssistantPush = (listener: Listener): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export type TurnOnOutcome =
  | { status: 'on' }
  /** The person said no on the system's sheet. */
  | { status: 'denied' }
  /** The system will not ask again: only the phone's settings can allow it. */
  | { status: 'blocked' }
  /** Firebase gave no token, or the server refused it. */
  | { status: 'failed'; error?: ApiErrorPayload };

// A second tap while the first is still talking to the system would ask twice.
let turningOn: Promise<TurnOnOutcome> | null = null;

/** The person's tap on the switch. The only place the permission sheet is ever shown. */
export function turnOnAssistantPush(channelName: string): Promise<TurnOnOutcome> {
  if (turningOn) return turningOn;
  const run = (async (): Promise<TurnOnOutcome> => {
    if (!isPushBuilt()) return { status: 'failed' };
    await ensureAssistantChannel(channelName);
    const permission = await pushPermission();
    if (permission === 'blocked') return { status: 'blocked' };
    if (permission === 'askable' && !(await askPushPermission())) return { status: 'denied' };
    const token = await deviceToken();
    if (!token) return { status: 'failed' };
    const res = await registerPushDevice(token, 'ANDROID');
    if (res.error) return { status: 'failed', error: res.error };
    await savePushToken(token);
    // Registered again, so the token is no leftover of an account that left: the row moved.
    if ((await loadLeftoverToken()) === token) await saveLeftoverToken(null);
    setOn(true);
    return { status: 'on' };
  })();
  turningOn = run;
  void run.finally(() => {
    if (turningOn === run) turningOn = null;
  });
  return run;
}

/** Takes a token back from the server and from Firebase, keeping it as a leftover when neither worked. */
async function takeBack(token: string, tellServer: boolean): Promise<void> {
  const told = tellServer ? !(await forgetPushDevice(token)).error : false;
  const dropped = await dropDeviceToken();
  await saveLeftoverToken(told || dropped ? null : token);
}

/** The person switched it off. The switch moves at once; the taking back follows. */
export async function turnOffAssistantPush(): Promise<void> {
  const token = await loadPushToken();
  await savePushToken(null);
  setOn(false);
  if (token) await takeBack(token, true);
}

/**
 * Signing out. Runs while the session can still speak for the account, and forgets the local
 * token FIRST: a dead session answers 401, the HTTP client then signs out again, and that
 * second pass must find nothing left to do here.
 */
export async function signOutAssistantPush(): Promise<void> {
  const token = await loadPushToken();
  if (!token) {
    setOn(false);
    return;
  }
  await savePushToken(null);
  setOn(false);
  await takeBack(token, true);
}

/**
 * Called once the account is known, on every start. Renews the registration when notifications
 * are on here, and finishes a taking back that could not finish earlier.
 */
export async function syncAssistantPush(channelName: string): Promise<void> {
  if (!isPushBuilt()) {
    setOn(false);
    return;
  }

  const stored = await loadPushToken();
  const leftover = await loadLeftoverToken();
  if (leftover && leftover !== stored) {
    if (stored) {
      // Firebase has since given this install another token, the one in use here. The leftover
      // died when that happened, and deleting the install's token now would kill the live one.
      await saveLeftoverToken(null);
    } else if (await dropDeviceToken()) {
      // Whoever is signed in now, the old token must die. The server is not asked: the row may
      // belong to an account that already left, and a dead token removes it either way.
      await saveLeftoverToken(null);
    }
  }
  if (!stored) {
    setOn(false);
    return;
  }

  // Allowed here and then refused in the phone's own settings: nothing would show any more,
  // so the server should stop sending.
  if ((await pushPermission()) !== 'granted') {
    await savePushToken(null);
    setOn(false);
    await takeBack(stored, true);
    return;
  }

  setOn(true);
  await ensureAssistantChannel(channelName);
  const token = await deviceToken();
  // No token right now (no network, Play services busy): still on, the next start renews it.
  if (!token) return;
  const res = await registerPushDevice(token, 'ANDROID');
  if (res.error) return;
  if (token !== stored) {
    await savePushToken(token);
    // The old row would die at its next send anyway. Telling the server spares it that send.
    void forgetPushDevice(stored);
  }
}

/** Firebase replaced the token while the app was running. */
export async function renewAssistantPush(token: string): Promise<void> {
  if (!isPushBuilt()) return;
  const stored = await loadPushToken();
  if (!stored || stored === token) return;
  const res = await registerPushDevice(token, 'ANDROID');
  if (res.error) return;
  await savePushToken(token);
  void forgetPushDevice(stored);
}

/** Test seam: module state survives between cases otherwise. */
export function __resetAssistantPush(): void {
  on = false;
  turningOn = null;
  listeners.clear();
}
