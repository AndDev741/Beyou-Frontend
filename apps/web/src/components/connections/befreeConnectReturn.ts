import { BEFREE_CONNECT_STATE } from "@beyou/types/connections/connections";

/**
 * beFree's answer to a consent trip, read off the address it returned to.
 *
 * beFree comes back to `/`, the one address the server lets an outside app return to, with
 * the parameter names Google uses. `state` tells the trips apart: a sign-in's is a bare UUID,
 * a Google connection's starts with `gconn.`, and beFree's starts with `bfconn.`.
 */
export type BefreeConnectAnswer = {
    state: string;
    /** The authorisation code, or null when beFree came back with an error instead. */
    code: string | null;
    /** beFree's error (`access_denied` when the person said no), or null. */
    error: string | null;
};

/** Null for every load of `/` that is not a return from beFree, which is nearly all. */
export function readBefreeConnectAnswer(search: string): BefreeConnectAnswer | null {
    const params = new URLSearchParams(search);
    const state = params.get("state");
    if (!state || !state.startsWith(BEFREE_CONNECT_STATE)) return null;
    const code = params.get("code");
    // A return with neither is still ours, since the state says so, and it cannot be finished.
    const error = params.get("error") ?? (code ? null : "missing_code");
    return { state, code: error ? null : code, error };
}

/** The person closed beFree's screen or pressed Cancel. Nothing went wrong. */
export const isBefreeDenied = (answer: BefreeConnectAnswer) => answer.error === "access_denied";
