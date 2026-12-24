/** Where an outside agent (Claude, ChatGPT) sends the browser to ask for access. The backend names it. */
export const AGENT_CONSENT_ROUTE = "/oauth/authorize";

const KEY = "beyou-agent-consent";

/** After this the app that asked has most likely given up, and the person moved on. */
const KEPT_MS = 10 * 60 * 1000;

/**
 * An agent's request that arrived before anybody was signed in.
 *
 * Every sign-in (password, Google, a federated provider) ends on `/dashboard`, and two of them
 * leave the site on the way. So the request waits in `sessionStorage`, which survives that trip
 * in the same tab, and `ProtectedRoute` picks it up on arrival. That one place covers all of them.
 */
export function rememberAgentConsent(search: string): void {
    try {
        sessionStorage.setItem(KEY, JSON.stringify({ search, at: Date.now() }));
    } catch {
        // Storage switched off: the person starts again from the app, this time signed in.
    }
}

/** The query string of the request still waiting, or null. */
export function pendingAgentConsent(): string | null {
    try {
        const { search, at } = JSON.parse(sessionStorage.getItem(KEY) ?? "null") ?? {};
        return typeof search === "string" && typeof at === "number" && Date.now() - at < KEPT_MS ? search : null;
    } catch {
        return null;
    }
}

export function forgetAgentConsent(): void {
    try {
        sessionStorage.removeItem(KEY);
    } catch {
        // Nothing was kept either.
    }
}
