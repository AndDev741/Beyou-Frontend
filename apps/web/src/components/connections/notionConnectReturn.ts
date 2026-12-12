import { NOTION_CONNECT_STATE } from "@beyou/types/connections/connections";

/**
 * Notion's answer to a consent trip, read off the address it returned to.
 *
 * Notion comes back to `/`, the one address the server lets an outside app return to, with
 * the parameter names Google uses. `state` tells the trips apart: a sign-in's is a bare UUID,
 * a Google connection's starts with `gconn.`, beFree's with `bfconn.` and Notion's with
 * `ntconn.`.
 */
export type NotionConnectAnswer = {
    state: string;
    /** The authorisation code, or null when Notion came back with an error instead. */
    code: string | null;
    /** Notion's error (`access_denied` when the person said no), or null. */
    error: string | null;
    /**
     * Who Notion says issued the code. It rides along to the server, which refuses a code
     * whose issuer is somebody else. Null when the return carried none.
     */
    iss: string | null;
};

/** Null for every load of `/` that is not a return from Notion, which is nearly all. */
export function readNotionConnectAnswer(search: string): NotionConnectAnswer | null {
    const params = new URLSearchParams(search);
    const state = params.get("state");
    if (!state || !state.startsWith(NOTION_CONNECT_STATE)) return null;
    const code = params.get("code");
    // A return with neither is still ours, since the state says so, and it cannot be finished.
    const error = params.get("error") ?? (code ? null : "missing_code");
    return { state, code: error ? null : code, error, iss: params.get("iss") };
}

/** The person closed Notion's screen or pressed Cancel. Nothing went wrong. */
export const isNotionDenied = (answer: NotionConnectAnswer) => answer.error === "access_denied";
