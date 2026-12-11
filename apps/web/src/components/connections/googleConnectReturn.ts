import {
    GOOGLE_CONNECT_DEEP_LINK,
    GOOGLE_CONNECT_STATE_MOBILE,
    GOOGLE_CONNECT_STATE_WEB,
    type ConnectionClient,
} from "@beyou/types/connections/connections";

/**
 * Google's answer to a consent trip for Connected apps, read off the address it returned to.
 *
 * Google comes back to `/`, the address the Google sign-in already uses, with the same
 * parameter names. `state` is what tells the two apart: a sign-in's state is a bare UUID kept
 * in session storage, and a connection's starts with `gconn.w.` (started in a browser) or
 * `gconn.m.` (started in the phone app, which has to be handed the answer).
 */
export type GoogleConnectAnswer = {
    client: ConnectionClient;
    state: string;
    /** The authorisation code, or null when Google came back with an error instead. */
    code: string | null;
    /** Google's error (`access_denied` when the person said no), or null. */
    error: string | null;
};

/** Null for every load of `/` that is not a return from a connection trip, which is nearly all. */
export function readGoogleConnectAnswer(search: string): GoogleConnectAnswer | null {
    const params = new URLSearchParams(search);
    const state = params.get("state");
    if (!state) return null;
    const client: ConnectionClient | null = state.startsWith(GOOGLE_CONNECT_STATE_WEB)
        ? "WEB"
        : state.startsWith(GOOGLE_CONNECT_STATE_MOBILE)
          ? "MOBILE"
          : null;
    if (!client) return null;
    const code = params.get("code");
    // A return with neither is still ours, since the state says so, and it cannot be finished.
    const error = params.get("error") ?? (code ? null : "missing_code");
    return { client, state, code: error ? null : code, error };
}

/** The person closed Google's screen or pressed Cancel. Nothing went wrong. */
export const isDenied = (answer: GoogleConnectAnswer) => answer.error === "access_denied";

/**
 * The link that hands the answer to the phone app, which finishes the connection with its own
 * session. An error travels the same way, so the app can say that nothing was connected.
 *
 * Percent-encoded with `encodeURIComponent` and not `URLSearchParams`: the latter writes a
 * space as `+`, which only a form-aware parser reads back as a space. Google's codes carry a
 * `/`, and whatever reads the link in the app must get the code back exactly.
 */
export function googleConnectDeepLink(answer: GoogleConnectAnswer): string {
    const first = answer.code
        ? `code=${encodeURIComponent(answer.code)}`
        : `error=${encodeURIComponent(answer.error ?? "missing_code")}`;
    return `${GOOGLE_CONNECT_DEEP_LINK}?${first}&state=${encodeURIComponent(answer.state)}`;
}
