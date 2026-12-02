/**
 * "Second Brain changed somewhere else, read it again."
 *
 * The Second Brain page holds what it read in local state on both apps (no slice, see
 * `useSecondBrain`). The assistant writes from outside it: `rememberAboutUser` adds a profile
 * line and `rememberAboutItem` a note while the page may be open under the chat. When its turn
 * reports the `secondBrain` domain, each app's agent refresh calls `refreshSecondBrain` and an
 * open page reads itself again, quietly.
 *
 * The same plain listener set the calendar uses (`calendarChanges.ts`), and for the same
 * reason: the phone has no `window` to dispatch events on, and both apps should hear the same
 * thing the same way. With no page open nobody is listening and nothing is fetched.
 */
type Listener = () => void;

const listeners = new Set<Listener>();

/** Tells every open Second Brain page to read itself again. */
export function refreshSecondBrain(): void {
    // A copy, so a listener that unsubscribes while being called does not skip its neighbour.
    for (const listener of [...listeners]) {
        try {
            listener();
        } catch {
            /* one page failing to read must not stop another */
        }
    }
}

/** Subscribes until the returned function is called. */
export function onSecondBrainRefresh(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}
