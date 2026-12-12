import * as SecureStore from 'expo-secure-store';

/**
 * What this phone remembers about notifications, in the keychain like the tutorial phase.
 *
 * `token` is the Firebase token registered for the account that is signed in. Its presence IS
 * "notifications are on here": the server keeps no switch, only the row for this token.
 *
 * `leftover` is a token that should be gone and could not be taken back at the time (the phone
 * was offline when the person switched off or signed out). It is retried on the next start, so
 * a phone that left an account stops hearing about it.
 */
const TOKEN_KEY = 'beyou.push.token';
const LEFTOVER_KEY = 'beyou.push.leftover';

const read = async (key: string): Promise<string | null> => {
  try {
    const value = await SecureStore.getItemAsync(key);
    return value && value.length > 0 ? value : null;
  } catch {
    return null;
  }
};

const write = async (key: string, value: string | null): Promise<void> => {
  try {
    if (value) await SecureStore.setItemAsync(key, value);
    else await SecureStore.deleteItemAsync(key);
  } catch {
    // Best effort. A failed write means the switch reads off after a restart, and the server
    // row is taken back by Firebase once the token dies.
  }
};

export const loadPushToken = (): Promise<string | null> => read(TOKEN_KEY);
export const savePushToken = (token: string | null): Promise<void> => write(TOKEN_KEY, token);
export const loadLeftoverToken = (): Promise<string | null> => read(LEFTOVER_KEY);
export const saveLeftoverToken = (token: string | null): Promise<void> => write(LEFTOVER_KEY, token);
