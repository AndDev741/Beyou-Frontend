/**
 * Leaves the app for another address: Google's consent screen, or the phone app's deep link.
 *
 * A function of its own so the two places that do it say what they mean, and so a test can
 * watch where the browser was sent. jsdom refuses to navigate and cannot be spied on through
 * `window.location`.
 */
export function leaveTo(url: string): void {
    window.location.assign(url);
}
