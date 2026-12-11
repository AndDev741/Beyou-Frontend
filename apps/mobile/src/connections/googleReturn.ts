import type { TFunction } from 'i18next';
import type { ApiErrorPayload } from '@beyou/api/apiError';
import type { Connections } from '@beyou/types/connections/connections';
import type { AppDispatch, RootState } from '../store';
import { finishConnection } from './connectionsActions';

type Answer = { success?: Connections; error?: ApiErrorPayload };

/**
 * The consent trips this app has already handed to the server, by their `state`.
 *
 * A ticket is good for one call. The return screen can be mounted more than once for the same
 * trip: the web page tries the deep link on load and also offers a button for it, and a second
 * tap is a second link. Sent twice, the second call finds the ticket spent and answers "that
 * attempt expired" to a person whose Google account was connected a second earlier. So the
 * second screen is given the first one's answer.
 *
 * A call that never reached the server is forgotten, because that one is worth sending again.
 */
const attempts = new Map<string, Promise<Answer>>();

/** A few are plenty: a person makes one trip at a time. */
const KEEP = 8;

export const finishOnce =
  (code: string, state: string, t: TFunction) =>
  (dispatch: AppDispatch, _getState: () => RootState): Promise<Answer> => {
    const known = attempts.get(state);
    if (known) return known;
    const attempt = dispatch(finishConnection(code, state, t)).then((answer) => {
      // No key means the server never judged it: the network gave out, or the request timed
      // out. The ticket may well be unspent.
      if (!answer.success && !answer.error?.errorKey) attempts.delete(state);
      return answer;
    });
    attempts.set(state, attempt);
    if (attempts.size > KEEP) {
      const oldest = attempts.keys().next().value;
      if (oldest !== undefined) attempts.delete(oldest);
    }
    return attempt;
  };

/** Tests start with no trips on record; nothing in the app calls this. */
export function resetGoogleReturn(): void {
  attempts.clear();
}
