import { TFunction } from 'i18next';
import { getHttpClient, ApiError } from '../httpClient';
import { ApiErrorPayload, parseApiError } from '../apiError';
import { getLogger } from '../logger';
import type { AgentConsent, AgentDecision, ConnectedAgents } from '@beyou/types/connections/connections';

type Result<T> = { success?: T; error?: ApiErrorPayload };

/**
 * The outside agents that work with this Beyou over MCP: the list, and the consent page.
 *
 * Every failure comes back as `{ error }`, like the rest of `@beyou/api`.
 */

const fail = <T>(e: unknown, t: TFunction): Result<T> => {
    if (e instanceof ApiError) {
        getLogger().error(e);
        return { error: parseApiError(e) };
    }
    return { error: { message: t('UnexpectedError') } };
};

export async function getConnectedAgents(t: TFunction): Promise<Result<ConnectedAgents>> {
    try {
        const response = await getHttpClient().get<ConnectedAgents>('/connections/agents');
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Ends one agent's access. It takes effect on that agent's next request. */
export async function disconnectAgent(id: string, t: TFunction): Promise<Result<ConnectedAgents>> {
    try {
        const response = await getHttpClient().delete<ConnectedAgents>(`/connections/agents/${id}`);
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/**
 * Who is asking, for the consent page. `search` is the page's own query string, passed on as it
 * arrived, so the server judges what the app sent and not something this client rebuilt.
 *
 * A request the server refuses carries OAuth's code (`invalid_client` and the like) in
 * `error.message`: `parseApiError` reads the body's `error` field into it.
 */
export async function getAgentConsent(search: string, t: TFunction): Promise<Result<AgentConsent>> {
    try {
        const response = await getHttpClient().get<AgentConsent>(`/connections/agents/authorize${search}`);
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}

/** Sends the answer. What comes back is where the browser goes next, on a yes and on a no. */
export async function decideAgentConsent(
    search: string,
    decision: AgentDecision,
    t: TFunction,
): Promise<Result<{ redirect: string }>> {
    try {
        const response = await getHttpClient().post<{ redirect: string }>(
            `/connections/agents/authorize${search}`,
            decision,
        );
        return { success: response.data };
    } catch (e) {
        return fail(e, t);
    }
}
