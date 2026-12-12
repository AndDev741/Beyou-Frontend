/**
 * "Waiting for you": the queue of things the assistant wants to do outside Beyou.
 *
 * Nothing in this queue runs until a person says yes, and the yes runs it at Google before the
 * server answers. So what these tests hold is what the person is told afterwards: that it went
 * through, that it did not and why, or that it is held until something is fixed.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "react-toastify";
import {
    approveApproval,
    getAgentHome,
    getApprovals,
    rejectApproval,
} from "@beyou/api/connections/connectionsApi";
import type { Approval } from "@beyou/types/connections/connections";
import { renderWithProviders } from "../../test/test-utils";
import {
    befreeApproval,
    eventApproval,
    homeOf,
    mailApproval,
    notionApproval,
    taskApproval,
} from "../../test/connectionsFixtures";
import ApprovalsTray from "./ApprovalsTray";
import { getConnectionsState, resetConnectionsStore } from "./connectionsStore";

vi.mock("@beyou/api/connections/connectionsApi", () => ({
    getApprovals: vi.fn(),
    getAgentHome: vi.fn(),
    approveApproval: vi.fn(),
    rejectApproval: vi.fn(),
}));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const queue = (pending: Approval[], recent: Approval[] = []) => {
    vi.mocked(getApprovals).mockResolvedValue({ success: { pending, recent } });
    vi.mocked(getAgentHome).mockResolvedValue({ success: homeOf(pending.length) });
};

const card = (id: string) => {
    const found = screen.getAllByTestId("approval-card").find((item) => item.getAttribute("data-approval-id") === id);
    if (!found) throw new Error(`no approval card for ${id}`);
    return found;
};

beforeEach(() => {
    vi.clearAllMocks();
    resetConnectionsStore();
});

describe("ApprovalsTray", () => {
    it("draws nothing while the queue and the recent list are both empty", async () => {
        queue([]);
        const { container } = renderWithProviders(<ApprovalsTray />);

        await waitFor(() => expect(getConnectionsState().approvals).not.toBeNull());
        expect(container).toBeEmptyDOMElement();
    });

    it("counts what is waiting and shows each proposal with the detail a person decides on", async () => {
        queue([mailApproval(), eventApproval(), taskApproval()]);
        renderWithProviders(<ApprovalsTray />);

        const title = await screen.findByTestId("approvals-tray-title");
        expect(title).toHaveAttribute("data-count", "3");
        expect(screen.getAllByTestId("approval-card")).toHaveLength(3);

        const mail = within(card("ap-mail"));
        expect(mail.getByText("ApprovalKindGMAIL_SEND")).toBeInTheDocument();
        expect(mail.getByText("ana@example.com")).toBeInTheDocument();
        expect(mail.getByText("Thursday")).toBeInTheDocument();
        expect(mail.getByText("You asked me to confirm Thursday.")).toBeInTheDocument();

        expect(within(card("ap-event")).getByText("Rua Augusta 100")).toBeInTheDocument();
        // A proposal from the assistant's own pass says so: nobody asked for it in a chat.
        expect(within(card("ap-task")).getByText("ApprovalFromPass")).toBeInTheDocument();
        expect(within(card("ap-mail")).queryByText("ApprovalFromPass")).not.toBeInTheDocument();
    });

    /** An email is never approved on its subject alone: the whole text is one press away. */
    it("keeps an email's text folded until it is asked for", async () => {
        queue([mailApproval()]);
        renderWithProviders(<ApprovalsTray />);

        const toggle = await screen.findByTestId("approval-body-toggle");
        expect(screen.queryByTestId("approval-body")).not.toBeInTheDocument();
        expect(toggle).toHaveAttribute("aria-expanded", "false");

        fireEvent.click(toggle);

        expect(screen.getByTestId("approval-body")).toHaveTextContent("Hi Ana, Thursday works for me.");
        expect(toggle).toHaveAttribute("aria-expanded", "true");
    });

    it("approves: the card stays where it was pressed, says done and links to the result", async () => {
        queue([eventApproval(), mailApproval()]);
        vi.mocked(approveApproval).mockResolvedValue({
            success: eventApproval({ status: "DONE", link: "https://calendar.google.com/event?eid=1" }),
        });
        renderWithProviders(<ApprovalsTray />);

        fireEvent.click(within(await waitFor(() => card("ap-event"))).getByTestId("approval-approve"));

        await waitFor(() => expect(card("ap-event")).toHaveAttribute("data-status", "DONE"));
        expect(approveApproval).toHaveBeenCalledWith("ap-event", expect.any(Function));
        expect(rejectApproval).not.toHaveBeenCalled();

        const done = within(card("ap-event"));
        expect(done.getByTestId("approval-status")).toHaveTextContent("ApprovalStatusDONE");
        expect(done.getByTestId("approval-link")).toHaveAttribute("href", "https://calendar.google.com/event?eid=1");
        expect(done.queryByTestId("approval-approve")).not.toBeInTheDocument();
        expect(done.queryByTestId("approval-reject")).not.toBeInTheDocument();

        // Still first, above the one that is still waiting, and the count is the one left.
        expect(screen.getAllByTestId("approval-card")[0]).toBe(card("ap-event"));
        expect(screen.getByTestId("approvals-tray-title")).toHaveAttribute("data-count", "1");
        expect(getConnectionsState().home?.pendingApprovals).toBe(1);
    });

    it("rejects: nothing runs, and the card says it was rejected", async () => {
        queue([mailApproval()]);
        vi.mocked(rejectApproval).mockResolvedValue({ success: mailApproval({ status: "REJECTED" }) });
        renderWithProviders(<ApprovalsTray />);

        fireEvent.click(await screen.findByTestId("approval-reject"));

        await waitFor(() => expect(card("ap-mail")).toHaveAttribute("data-status", "REJECTED"));
        expect(rejectApproval).toHaveBeenCalledWith("ap-mail", expect.any(Function));
        expect(approveApproval).not.toHaveBeenCalled();
        expect(screen.getByTestId("approval-status")).toHaveTextContent("ApprovalStatusREJECTED");
        expect(screen.queryByTestId("approval-error")).not.toBeInTheDocument();
        expect(screen.getByTestId("approvals-tray-title")).toHaveAttribute("data-count", "0");
    });

    /**
     * A failed approval is an answer, not a refused request: the approval comes back FAILED
     * with the server's reason as a key. The card reads that key through the locale files and
     * stays on screen, because a toast that fades is no place to learn an email was not sent.
     */
    it("says why an approved action did not go through, and offers no second try", async () => {
        queue([mailApproval()]);
        vi.mocked(approveApproval).mockResolvedValue({
            success: mailApproval({ status: "FAILED", errorKey: "GOOGLE_REQUEST_FAILED" }),
        });
        renderWithProviders(<ApprovalsTray />);

        fireEvent.click(await screen.findByTestId("approval-approve"));

        const error = await screen.findByTestId("approval-error");
        expect(error).toHaveAttribute("role", "alert");
        expect(error).toHaveTextContent("ApprovalFailedDetail");
        expect(error).toHaveTextContent("GOOGLE_REQUEST_FAILED");
        expect(card("ap-mail")).toHaveAttribute("data-status", "FAILED");
        expect(screen.getByTestId("approval-status")).toHaveTextContent("ApprovalStatusFAILED");
        expect(screen.queryByTestId("approval-approve")).not.toBeInTheDocument();
        expect(screen.queryByTestId("approval-reject")).not.toBeInTheDocument();
        expect(toast.error).not.toHaveBeenCalled();
    });

    /**
     * Approving can come back still PENDING with a reason: nothing ran because Google is not
     * connected, or a permission is missing. That is not final. The card says what is in the
     * way and keeps both buttons, so the person can fix it and press Approve again.
     */
    it("holds an approval that could not run yet, with the reason and both buttons", async () => {
        queue([eventApproval()]);
        vi.mocked(approveApproval)
            .mockResolvedValueOnce({ success: eventApproval({ errorKey: "CONNECTION_CONSENT_NEEDED" }) })
            .mockResolvedValueOnce({ success: eventApproval({ status: "DONE", link: "https://calendar.google.com/x" }) });
        renderWithProviders(<ApprovalsTray />);

        fireEvent.click(await screen.findByTestId("approval-approve"));

        const error = await screen.findByTestId("approval-error");
        expect(error).toHaveTextContent("ApprovalBlockedDetail");
        expect(error).toHaveTextContent("CONNECTION_CONSENT_NEEDED");
        expect(card("ap-event")).toHaveAttribute("data-status", "PENDING");
        expect(screen.getByTestId("approval-approve")).toBeEnabled();
        expect(screen.getByTestId("approval-reject")).toBeEnabled();
        // Still waiting, so still counted.
        expect(screen.getByTestId("approvals-tray-title")).toHaveAttribute("data-count", "1");
        expect(getConnectionsState().home?.pendingApprovals).toBe(1);

        fireEvent.click(screen.getByTestId("approval-approve"));

        await waitFor(() => expect(card("ap-event")).toHaveAttribute("data-status", "DONE"));
        expect(approveApproval).toHaveBeenCalledTimes(2);
        expect(screen.queryByTestId("approval-error")).not.toBeInTheDocument();
    });

    it("shows the reason on a held approval that arrives that way in the queue", async () => {
        queue([mailApproval({ errorKey: "CONNECTION_NOT_CONNECTED" })]);
        renderWithProviders(<ApprovalsTray />);

        expect(await screen.findByTestId("approval-error")).toHaveTextContent("CONNECTION_NOT_CONNECTED");
        expect(screen.getByTestId("approval-approve")).toBeEnabled();
        expect(screen.getByTestId("approval-reject")).toBeEnabled();
    });

    /**
     * The server refusing the request is the other kind of failure: the approval on screen was
     * already decided elsewhere, or it expired. The queue is read again, so the card stops
     * offering buttons that can only fail.
     */
    it("reads the queue again when the server says the card on screen is out of date", async () => {
        queue([mailApproval()]);
        vi.mocked(approveApproval).mockResolvedValue({ error: { errorKey: "APPROVAL_CLOSED" } });
        renderWithProviders(<ApprovalsTray />);

        const approve = await screen.findByTestId("approval-approve");
        vi.mocked(getApprovals).mockResolvedValue({
            success: { pending: [], recent: [mailApproval({ status: "DONE", link: null })] },
        });
        fireEvent.click(approve);

        await waitFor(() => expect(card("ap-mail")).toHaveAttribute("data-status", "DONE"));
        expect(toast.error).toHaveBeenCalledTimes(1);
        expect(getApprovals).toHaveBeenCalledTimes(2);
    });

    it("keeps what was decided before this visit folded under 'recent'", async () => {
        queue([mailApproval()], [eventApproval({ status: "EXPIRED" })]);
        renderWithProviders(<ApprovalsTray />);

        const toggle = await screen.findByTestId("approvals-recent-toggle");
        expect(screen.getAllByTestId("approval-card")).toHaveLength(1);

        fireEvent.click(toggle);

        const recent = within(screen.getByTestId("approvals-recent"));
        expect(recent.getByTestId("approval-card")).toHaveAttribute("data-approval-id", "ap-event");
        expect(recent.getByText("ApprovalExpiredDetail")).toBeInTheDocument();
    });

    it("says the queue could not be read, and reads it again on request", async () => {
        vi.mocked(getApprovals).mockResolvedValue({ error: { message: "down" } });
        vi.mocked(getAgentHome).mockResolvedValue({ error: { message: "down" } });
        renderWithProviders(<ApprovalsTray />);

        const failed = await screen.findByTestId("approvals-failed");
        expect(failed).toHaveTextContent("ApprovalsLoadFailed");

        queue([mailApproval()]);
        fireEvent.click(within(failed).getByRole("button", { name: "TryAgain" }));

        expect(await screen.findByTestId("approval-card")).toBeInTheDocument();
        expect(screen.queryByTestId("approvals-failed")).not.toBeInTheDocument();
    });
});

/**
 * A change to the beFree ledger is a card like the others, with one difference that matters:
 * it is about money, so every value beFree will be given is on the card before the yes.
 */
describe("ApprovalsTray, a change to the beFree ledger", () => {
    it("shows the tool beFree will run and each value it will be given", async () => {
        queue([befreeApproval()]);
        renderWithProviders(<ApprovalsTray />);

        await screen.findByTestId("approvals-tray-title");
        const befree = card("ap-befree");
        expect(within(befree).getByText("ApprovalKindBEFREE_ACTION")).toBeInTheDocument();
        expect(within(befree).getByRole("heading", { name: "Record lunch: 12.50 EUR" })).toBeInTheDocument();
        const detail = within(befree).getByTestId("approval-befree");
        expect(detail).toHaveTextContent("ApprovalBefreeActionAdd a transaction");
        expect(detail).toHaveTextContent("Amount-12.5");
        expect(detail).toHaveTextContent("DescriptionLunch");
        expect(detail).toHaveTextContent("CategoryFood");
    });

    it("approves it through the same route and says it is done, with no link to open", async () => {
        queue([befreeApproval()]);
        vi.mocked(approveApproval).mockResolvedValue({ success: befreeApproval({ status: "DONE" }) });
        renderWithProviders(<ApprovalsTray />);
        await screen.findByTestId("approvals-tray-title");

        fireEvent.click(within(card("ap-befree")).getByTestId("approval-approve"));

        await waitFor(() => expect(within(card("ap-befree")).getByTestId("approval-status")).toHaveTextContent("ApprovalStatusDONE"));
        expect(approveApproval).toHaveBeenCalledWith("ap-befree", expect.any(Function));
        expect(within(card("ap-befree")).queryByTestId("approval-link")).toBeNull();
    });

    /** The shared connection keys are worded for Google. On this card they are said for beFree. */
    it("says why an approved change is held in beFree's words, and keeps both buttons", async () => {
        queue([befreeApproval()]);
        vi.mocked(approveApproval).mockResolvedValue({
            success: befreeApproval({ status: "PENDING", errorKey: "CONNECTION_NOT_CONNECTED" }),
        });
        renderWithProviders(<ApprovalsTray />);
        await screen.findByTestId("approvals-tray-title");

        fireEvent.click(within(card("ap-befree")).getByTestId("approval-approve"));

        const error = await within(card("ap-befree")).findByTestId("approval-error");
        expect(error).toHaveTextContent("ApprovalBlockedDetail BEFREE_CONNECTION_NOT_CONNECTED");
        expect(within(card("ap-befree")).getByTestId("approval-approve")).toBeEnabled();
        expect(within(card("ap-befree")).getByTestId("approval-reject")).toBeEnabled();
    });

    it("says a failed change with beFree's own key", async () => {
        queue([], [befreeApproval({ status: "FAILED", errorKey: "BEFREE_REQUEST_FAILED" })]);
        renderWithProviders(<ApprovalsTray />);

        fireEvent.click(await screen.findByTestId("approvals-recent-toggle"));

        expect(within(card("ap-befree")).getByTestId("approval-error")).toHaveTextContent(
            "ApprovalFailedDetail BEFREE_REQUEST_FAILED",
        );
    });

    it("draws a kind this build has never heard of by its title alone", async () => {
        queue([{ ...befreeApproval(), id: "ap-new", kind: "SOMETHING_NEW" } as unknown as Approval]);
        renderWithProviders(<ApprovalsTray />);

        await screen.findByTestId("approvals-tray-title");
        expect(within(card("ap-new")).getByRole("heading", { name: "Record lunch: 12.50 EUR" })).toBeInTheDocument();
        expect(within(card("ap-new")).queryByTestId("approval-befree")).toBeNull();
    });
});

/**
 * A change in Notion is a card like the others. Notion's arguments nest and a page's text is
 * long, so each value gets a line that says where it sits and the text gets a box of its own.
 */
describe("ApprovalsTray, a change in Notion", () => {
    it("shows the tool Notion will run and each value it will be given, the page's text in full", async () => {
        queue([notionApproval()]);
        renderWithProviders(<ApprovalsTray />);

        await screen.findByTestId("approvals-tray-title");
        const notion = card("ap-notion");
        expect(within(notion).getByText("ApprovalKindNOTION_ACTION")).toBeInTheDocument();
        expect(within(notion).getByRole("heading", { name: "Create the page Reading notes" })).toBeInTheDocument();
        const detail = within(notion).getByTestId("approval-notion");
        expect(detail).toHaveTextContent("ApprovalNotionActionCreate pages");
        expect(detail).toHaveTextContent("Parent · Page idabc123");
        expect(detail).toHaveTextContent("Pages · Properties · TitleReading notes");
        const text = within(notion).getByTestId("approval-notion-text");
        expect(text.textContent).toBe("# Chapter one\nIt starts slowly.");
    });

    it("links to the page in Notion once it is done, in Notion's name", async () => {
        queue([notionApproval()]);
        vi.mocked(approveApproval).mockResolvedValue({
            success: notionApproval({ status: "DONE", link: "https://www.notion.so/Reading-notes-abc123" }),
        });
        renderWithProviders(<ApprovalsTray />);
        await screen.findByTestId("approvals-tray-title");

        fireEvent.click(within(card("ap-notion")).getByTestId("approval-approve"));

        const link = await within(card("ap-notion")).findByTestId("approval-link");
        expect(link).toHaveTextContent("ApprovalOpenNotion");
        expect(link).toHaveAttribute("href", "https://www.notion.so/Reading-notes-abc123");
        expect(link).toHaveAttribute("target", "_blank");
        expect(approveApproval).toHaveBeenCalledWith("ap-notion", expect.any(Function));
    });

    it("draws no link for a change that named no page, or for an address that is not the web", async () => {
        queue([], [
            notionApproval({ id: "ap-none", status: "DONE", link: null }),
            notionApproval({ id: "ap-odd", status: "DONE", link: "javascript:alert(1)" }),
        ]);
        renderWithProviders(<ApprovalsTray />);

        fireEvent.click(await screen.findByTestId("approvals-recent-toggle"));

        expect(within(card("ap-none")).queryByTestId("approval-link")).toBeNull();
        expect(within(card("ap-odd")).queryByTestId("approval-link")).toBeNull();
    });

    /** Approved while Notion is set to Read: the shared key names Google, this card names Notion. */
    it("says why an approved change is held in Notion's words, and keeps both buttons", async () => {
        queue([notionApproval()]);
        vi.mocked(approveApproval).mockResolvedValue({
            success: notionApproval({ status: "PENDING", errorKey: "CONNECTION_CONSENT_NEEDED" }),
        });
        renderWithProviders(<ApprovalsTray />);
        await screen.findByTestId("approvals-tray-title");

        fireEvent.click(within(card("ap-notion")).getByTestId("approval-approve"));

        const error = await within(card("ap-notion")).findByTestId("approval-error");
        expect(error).toHaveTextContent("ApprovalBlockedDetail NOTION_CONNECTION_CONSENT_NEEDED");
        expect(within(card("ap-notion")).getByTestId("approval-approve")).toBeEnabled();
        expect(within(card("ap-notion")).getByTestId("approval-reject")).toBeEnabled();
    });

    it("says a failed change with Notion's own key", async () => {
        queue([], [notionApproval({ status: "FAILED", errorKey: "NOTION_REQUEST_FAILED" })]);
        renderWithProviders(<ApprovalsTray />);

        fireEvent.click(await screen.findByTestId("approvals-recent-toggle"));

        expect(within(card("ap-notion")).getByTestId("approval-error")).toHaveTextContent(
            "ApprovalFailedDetail NOTION_REQUEST_FAILED",
        );
    });
});
