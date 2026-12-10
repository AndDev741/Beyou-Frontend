/**
 * The store behind the tray, the chat cards, the Connected apps block and the nav count.
 *
 * Its rules are the ones the four readers rely on without saying so: one read at a time, one
 * number for "waiting", and a queue that is never emptied by a read that failed.
 */
import type { TFunction } from "i18next";
import { approveApproval, getAgentHome, getApprovals, rejectApproval } from "@beyou/api/connections/connectionsApi";
import { eventApproval, homeOf, mailApproval, taskApproval } from "../../test/connectionsFixtures";
import {
    decideApproval,
    findApproval,
    getConnectionsState,
    hasUnreadNote,
    pendingCount,
    refreshInbox,
    resetConnectionsStore,
    setHome,
} from "./connectionsStore";

vi.mock("@beyou/api/connections/connectionsApi", () => ({
    getApprovals: vi.fn(),
    getAgentHome: vi.fn(),
    approveApproval: vi.fn(),
    rejectApproval: vi.fn(),
}));

const t = ((key: string) => key) as unknown as TFunction;

beforeEach(() => {
    vi.clearAllMocks();
    resetConnectionsStore();
    vi.mocked(getApprovals).mockResolvedValue({ success: { pending: [mailApproval()], recent: [] } });
    vi.mocked(getAgentHome).mockResolvedValue({ success: homeOf(1) });
});

describe("connectionsStore", () => {
    it("shares one read between callers that ask while it is in flight", async () => {
        await Promise.all([refreshInbox(t), refreshInbox(t), refreshInbox(t)]);

        expect(getApprovals).toHaveBeenCalledTimes(1);
        expect(getAgentHome).toHaveBeenCalledTimes(1);

        await refreshInbox(t);
        expect(getApprovals).toHaveBeenCalledTimes(2);
    });

    /** Until the list is read the summary's number is all there is; after, the list rules. */
    it("counts from the summary until the queue is read, then from the queue itself", async () => {
        expect(pendingCount(getConnectionsState())).toBe(0);

        setHome(homeOf(4));
        expect(pendingCount(getConnectionsState())).toBe(4);

        await refreshInbox(t);
        expect(pendingCount(getConnectionsState())).toBe(1);
    });

    it("keeps the queue it has when a later read fails, and only reports a failure with nothing to show", async () => {
        vi.mocked(getApprovals).mockResolvedValue({ error: { message: "down" } });
        vi.mocked(getAgentHome).mockResolvedValue({ error: { message: "down" } });
        await refreshInbox(t);
        expect(getConnectionsState().inboxFailed).toBe(true);
        expect(getConnectionsState().approvals).toBeNull();

        vi.mocked(getApprovals).mockResolvedValue({ success: { pending: [mailApproval()], recent: [] } });
        vi.mocked(getAgentHome).mockResolvedValue({ success: homeOf(1, { unread: true }) });
        await refreshInbox(t);
        expect(getConnectionsState().inboxFailed).toBe(false);

        vi.mocked(getApprovals).mockResolvedValue({ error: { message: "down" } });
        vi.mocked(getAgentHome).mockResolvedValue({ error: { message: "down" } });
        await refreshInbox(t);
        const state = getConnectionsState();
        expect(state.inboxFailed).toBe(false);
        expect(state.approvals?.pending).toHaveLength(1);
        expect(hasUnreadNote(state)).toBe(true);
    });

    it("moves a decided approval to the front of 'recent' and never keeps more than twenty", async () => {
        const recent = Array.from({ length: 20 }, (_, index) => eventApproval({ id: `old-${index}`, status: "DONE" }));
        vi.mocked(getApprovals).mockResolvedValue({ success: { pending: [mailApproval(), taskApproval()], recent } });
        vi.mocked(getAgentHome).mockResolvedValue({ success: homeOf(2) });
        await refreshInbox(t);
        vi.mocked(rejectApproval).mockResolvedValue({ success: mailApproval({ status: "REJECTED" }) });

        await decideApproval("ap-mail", "reject", t);

        const state = getConnectionsState();
        expect(state.approvals?.pending.map((approval) => approval.id)).toEqual(["ap-task"]);
        expect(state.approvals?.recent).toHaveLength(20);
        expect(state.approvals?.recent[0].id).toBe("ap-mail");
        expect(state.approvals?.recent.some((approval) => approval.id === "old-19")).toBe(false);
        expect(state.home?.pendingApprovals).toBe(1);
        expect(findApproval(state.approvals, "ap-mail")?.status).toBe("REJECTED");
    });

    /** Approved, and nothing ran: it is still waiting, now with the reason on it. */
    it("keeps an approval that came back still pending in the queue, with its reason", async () => {
        await refreshInbox(t);
        vi.mocked(approveApproval).mockResolvedValue({
            success: mailApproval({ errorKey: "CONNECTION_NOT_CONNECTED" }),
        });

        const answer = await decideApproval("ap-mail", "approve", t);

        const state = getConnectionsState();
        expect(answer.success?.status).toBe("PENDING");
        expect(state.approvals?.pending).toHaveLength(1);
        expect(state.approvals?.pending[0].errorKey).toBe("CONNECTION_NOT_CONNECTED");
        expect(state.approvals?.recent).toEqual([]);
        expect(pendingCount(state)).toBe(1);
        expect(state.home?.pendingApprovals).toBe(1);
    });

    it("leaves the queue alone when the server refuses for a reason that is not about its age", async () => {
        await refreshInbox(t);
        vi.mocked(approveApproval).mockResolvedValue({ error: { errorKey: "RATE_LIMIT_EXCEEDED" } });

        const answer = await decideApproval("ap-mail", "approve", t);

        expect(answer.error?.errorKey).toBe("RATE_LIMIT_EXCEEDED");
        expect(getConnectionsState().approvals?.pending).toHaveLength(1);
        expect(getApprovals).toHaveBeenCalledTimes(1);
    });
});
