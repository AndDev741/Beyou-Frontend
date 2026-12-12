import { getHttpClient, ApiError } from '../httpClient';
import { ApiErrorPayload, parseApiError } from '../apiError';
import { getLogger } from '../logger';

/**
 * Phone notifications for the assistant, as the server sees them.
 *
 * A phone that wants them hands over the token its install was given, and that row is the whole
 * switch: there is no preference to read back, because "on" is a fact about one phone and the
 * account may have several. So the phone remembers its own answer and these three calls only
 * tell the server.
 */

/** Whether the server can send at all. False where no sending key is configured. */
export type PushStatus = { available: boolean };

/** Which phone family the token belongs to. */
export type PushPlatform = 'ANDROID' | 'IOS';

type StatusResponse = { data?: PushStatus; error?: ApiErrorPayload };
type DoneResponse = { error?: ApiErrorPayload };

const failure = (e: unknown): { error: ApiErrorPayload } => {
    getLogger().error(e);
    if (e instanceof ApiError) {
        return { error: parseApiError(e) };
    }
    return { error: { errorKey: 'UnexpectedError' } };
};

/** Asks whether this server sends notifications. A server older than the feature answers 404. */
export async function getPushStatus(): Promise<StatusResponse> {
    try {
        const response = await getHttpClient().get<PushStatus>('/notification/push');
        return { data: { available: Boolean(response.data?.available) } };
    } catch (e) {
        return failure(e);
    }
}

/**
 * Registers this phone for the signed-in account. Sent again on every start: the server reads a
 * repeat as "still here", and a token that moved to another account moves with the phone.
 */
export async function registerPushDevice(token: string, platform: PushPlatform): Promise<DoneResponse> {
    try {
        await getHttpClient().put('/notification/push/device', { token, platform });
        return {};
    } catch (e) {
        return failure(e);
    }
}

/** Takes this phone off the account. Forgetting a token the server never had is not an error. */
export async function forgetPushDevice(token: string): Promise<DoneResponse> {
    try {
        await getHttpClient().post('/notification/push/device/forget', { token });
        return {};
    } catch (e) {
        return failure(e);
    }
}
