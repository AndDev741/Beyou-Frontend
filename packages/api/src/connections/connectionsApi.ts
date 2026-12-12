import { TFunction } from 'i18next';
import { getHttpClient, ApiError } from '../httpClient';
import { ApiErrorPayload, parseApiError } from '../apiError';
import { getLogger } from '../logger';
import type {
    AgentHome,
    AgentPassResult,
    Approval,
    Approvals,
    ConnectionLevel,
    Connections,
    GoogleConnectRequest,
    GoogleSource,
} from '@beyou/types/connections/connections';

type Result<T> = { success?: T; error?: ApiErrorPayload };

/**
 * How long a client waits for "run now". The pass reads Google and may end in one model call,
 * up to 90 seconds on the server, and the phone's client gives up at 20 unless told otherwise.
 */
export const AGENT_PASS_TIMEOUT_MS = 100_000;

/**
 * Approving runs the action at Google before it answers. Google is usually quick, and this keeps
 * the phone from giving up on a slow one and showing an error for something that then happened.
 */
export const APPROVAL_DECISION_TIMEOUT_MS = 45_000;

/**
 * Outside apps, the approval queue and the assistant's own pass.
 *
 * Every failure is caught here and returned as `{ error }`, like the rest of `@beyou/api`, so
 * web and mobile handle it the same way and neither can throw out of a render.
 */

const fail = <T>(e: unknown, t: TFunction): Result<T> => {
    if (e instanceof ApiError) {
        getLogger().error(e);
        return { error: parseApiError(e) };
    }
    return { error: { message: t('UnexpectedError') } };
};

export async function getConnections(t: TFunction): Promise<Result<Connections>> {
    try {
        const response = await getHttpClient().get<Connections>('/connections');
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Starts a consent trip. The answer is the Google address to send the person to. */
export async function startGoogleConnection(
    request: GoogleConnectRequest,
    t: TFunction,
): Promise<Result<{ authUrl: string }>> {
    try {
        const response = await getHttpClient().post<{ authUrl: string }>('/connections/google/start', request);
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Hands Google's answer to the server. Only the account that started the trip may finish it. */
export async function completeGoogleConnection(
    code: string,
    state: string,
    t: TFunction,
): Promise<Result<Connections>> {
    try {
        const response = await getHttpClient().post<Connections>('/connections/google/complete', { code, state });
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/**
 * Sets what the assistant may do with one source. A 409 `CONNECTION_CONSENT_NEEDED` means Google
 * has not given permission for that level yet: start a consent trip with the wanted levels.
 */
export async function setGoogleSourceLevel(
    source: GoogleSource,
    level: ConnectionLevel,
    t: TFunction,
): Promise<Result<Connections>> {
    try {
        const response = await getHttpClient().put<Connections>(`/connections/google/sources/${source}`, { level });
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Revokes the grant at Google and deletes what Beyou stored for it. */
export async function disconnectGoogle(t: TFunction): Promise<Result<Connections>> {
    try {
        const response = await getHttpClient().delete<Connections>('/connections/google');
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/**
 * Starts a trip to beFree's consent screen, for an administrator's account. `level` is what the
 * assistant should be allowed once connected; what the person allows on beFree's screen caps it.
 */
export async function startBefreeConnection(
    level: Exclude<ConnectionLevel, 'OFF'>,
    t: TFunction,
): Promise<Result<{ authUrl: string }>> {
    try {
        const response = await getHttpClient().post<{ authUrl: string }>('/connections/befree/start', { level });
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Hands beFree's answer to the server. Only the account that started the trip may finish it. */
export async function completeBefreeConnection(
    code: string,
    state: string,
    t: TFunction,
): Promise<Result<Connections>> {
    try {
        const response = await getHttpClient().post<Connections>('/connections/befree/complete', { code, state });
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/**
 * Sets what the assistant may do in beFree. A 409 `CONNECTION_CONSENT_NEEDED` means changes were
 * not allowed on beFree's screen: start a trip asking for `ACT`.
 */
export async function setBefreeLevel(level: ConnectionLevel, t: TFunction): Promise<Result<Connections>> {
    try {
        const response = await getHttpClient().put<Connections>('/connections/befree/level', { level });
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Ends the grant at beFree and deletes what Beyou stored for it. */
export async function disconnectBefree(t: TFunction): Promise<Result<Connections>> {
    try {
        const response = await getHttpClient().delete<Connections>('/connections/befree');
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/**
 * Starts a trip to Notion's consent screen, for an account that is shown Notion. `level` is
 * what the assistant should be allowed once connected. Notion's screen has no reading-only
 * choice, so the level is the only limit on what the assistant does there.
 */
export async function startNotionConnection(
    level: Exclude<ConnectionLevel, 'OFF'>,
    t: TFunction,
): Promise<Result<{ authUrl: string }>> {
    try {
        const response = await getHttpClient().post<{ authUrl: string }>('/connections/notion/start', { level });
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/**
 * Hands Notion's answer to the server. `iss` is the issuer Notion names on its way back; the
 * server refuses a code that says it came from somewhere else. Only the account that started
 * the trip may finish it.
 */
export async function completeNotionConnection(
    code: string,
    state: string,
    iss: string | null,
    t: TFunction,
): Promise<Result<Connections>> {
    try {
        const response = await getHttpClient().post<Connections>('/connections/notion/complete', { code, state, iss });
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Sets what the assistant may do in Notion. */
export async function setNotionLevel(level: ConnectionLevel, t: TFunction): Promise<Result<Connections>> {
    try {
        const response = await getHttpClient().put<Connections>('/connections/notion/level', { level });
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Ends the grant at Notion and deletes what Beyou stored for it. */
export async function disconnectNotion(t: TFunction): Promise<Result<Connections>> {
    try {
        const response = await getHttpClient().delete<Connections>('/connections/notion');
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

export async function getApprovals(t: TFunction): Promise<Result<Approvals>> {
    try {
        const response = await getHttpClient().get<Approvals>('/agent/approvals');
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Runs the queued action now. The answer says whether it worked (`DONE`) or not (`FAILED`). */
export async function approveApproval(id: string, t: TFunction): Promise<Result<Approval>> {
    try {
        const response = await getHttpClient().post<Approval>(
            `/agent/approvals/${id}/approve`,
            undefined,
            { timeout: APPROVAL_DECISION_TIMEOUT_MS },
        );
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

export async function rejectApproval(id: string, t: TFunction): Promise<Result<Approval>> {
    try {
        const response = await getHttpClient().post<Approval>(`/agent/approvals/${id}/reject`);
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

export async function getAgentHome(t: TFunction): Promise<Result<AgentHome>> {
    try {
        const response = await getHttpClient().get<AgentHome>('/agent/home');
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Lets the assistant read mail and calendar on its own, or stops it. */
export async function setAgentProactive(enabled: boolean, t: TFunction): Promise<Result<AgentHome>> {
    try {
        const response = await getHttpClient().put<AgentHome>('/agent/proactive', { enabled });
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** One pass right now. It answers when the pass is over, which can take over a minute. */
export async function runAgentPass(t: TFunction): Promise<Result<AgentPassResult>> {
    try {
        const response = await getHttpClient().post<AgentPassResult>(
            '/agent/proactive/run',
            undefined,
            { timeout: AGENT_PASS_TIMEOUT_MS },
        );
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** The person opened the assistant's note. */
export async function markAgentHomeSeen(t: TFunction): Promise<Result<AgentHome>> {
    try {
        const response = await getHttpClient().post<AgentHome>('/agent/home/seen');
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}
