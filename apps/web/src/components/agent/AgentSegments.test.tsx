/**
 * The segments of an assistant turn: a read becomes a chip, a write becomes a card
 * with a link to the section. The link NAVIGATES AND CLOSES the panel — going to
 * check the agent's work with the chat on top covers exactly what you went to see.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../test/test-utils";
import AgentSegments, { destinationFor } from "./AgentSegments";
import type { agentSegment } from "@beyou/types/agent/chatType";
import type { DiagramSpec } from "@beyou/types/notebook/diagram";

vi.mock("@beyou/api/notebook", () => ({
    appendDiagramToPage: vi.fn(),
    searchPages: vi.fn(),
    getNotebookHome: vi.fn(),
    getPage: vi.fn(),
    getBoard: vi.fn(),
    getTopicTree: vi.fn(),
}));
import { appendDiagramToPage, getNotebookHome, searchPages } from "@beyou/api/notebook";

vi.mock("@beyou/api/connections/connectionsApi", () => ({
    getApprovals: vi.fn(),
    getAgentHome: vi.fn(),
    approveApproval: vi.fn(),
    rejectApproval: vi.fn(),
}));
import { approveApproval, getAgentHome, getApprovals } from "@beyou/api/connections/connectionsApi";
import { eventApproval, homeOf, mailApproval } from "../../test/connectionsFixtures";
import { getConnectionsState, resetConnectionsStore } from "../connections/connectionsStore";

const tool = (over: Partial<agentSegment> = {}): agentSegment =>
    ({ type: "tool", tool: "createRoutine", status: "finished", ...over }) as agentSegment;

test("a read tool stays a chip, with no link", () => {
    renderWithProviders(
        <AgentSegments segments={[tool({ tool: "getUserRoutines" })]} onInternalLink={vi.fn()} />
    );

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test("a write tool becomes a card that links to its section", () => {
    renderWithProviders(<AgentSegments segments={[tool()]} onInternalLink={vi.fn()} />);

    expect(screen.getByRole("button", { name: /Routines/i })).toBeInTheDocument();
});

test("the card link hands the route to the panel, which closes it", async () => {
    const onInternalLink = vi.fn();
    renderWithProviders(<AgentSegments segments={[tool()]} onInternalLink={onInternalLink} />);

    await userEvent.click(screen.getByRole("button", { name: /Routines/i }));

    expect(onInternalLink).toHaveBeenCalledWith("/routines");
});

/** What the assistant saves about the person is read and corrected on the Second Brain page. */
test("a note the assistant saved links to the Second Brain page", async () => {
    const onInternalLink = vi.fn();
    renderWithProviders(
        <AgentSegments
            segments={[tool({ tool: "rememberAboutItem" }), tool({ tool: "rememberAboutUser" })]}
            onInternalLink={onInternalLink}
        />
    );

    const links = screen.getAllByRole("button", { name: /SecondBrain/ });
    expect(links).toHaveLength(2);
    await userEvent.click(links[0]);

    expect(onInternalLink).toHaveBeenCalledWith("/second-brain");
});

test("reading a thing's notes, and the old memory tools, stay chips", () => {
    renderWithProviders(
        <AgentSegments
            segments={[
                tool({ tool: "readItemNotes" }),
                tool({ tool: "updateGlobalContext" }),
                tool({ tool: "updateChatContext" }),
            ]}
            onInternalLink={vi.fn()}
        />
    );

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test("a failed write stays a chip — there is nothing to go and see", () => {
    renderWithProviders(
        <AgentSegments segments={[tool({ error: "boom" })]} onInternalLink={vi.fn()} />
    );

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test("an in-flight write stays a chip until it finishes", () => {
    renderWithProviders(
        <AgentSegments segments={[tool({ status: "started" })]} onInternalLink={vi.fn()} />
    );

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test("a markdown internal link routes through the same handler", async () => {
    const onInternalLink = vi.fn();
    renderWithProviders(
        <AgentSegments
            segments={[{ type: "text", text: "veja [suas rotinas](/routines)" } as agentSegment]}
            onInternalLink={onInternalLink}
        />
    );

    await userEvent.click(screen.getByRole("link", { name: "suas rotinas" }));

    expect(onInternalLink).toHaveBeenCalledWith("/routines");
});

describe("destinationFor", () => {
    it("routes each domain to its own section", () => {
        expect(destinationFor("createHabit")?.route).toBe("/habits");
        expect(destinationFor("editCategory")?.route).toBe("/categories");
        expect(destinationFor("createTask")?.route).toBe("/tasks");
        expect(destinationFor("completeGoal")?.route).toBe("/goals");
        expect(destinationFor("createRoutine")?.route).toBe("/routines");
        expect(destinationFor("createQuickNote")?.route).toBe("/ideas");
        expect(destinationFor("createQuickNote")?.labelKey).toBe("Ideas");
        expect(destinationFor("createQuickNote")?.Icon).toBeDefined();
    });

    it("sends two-entity tools to the routine, not to the first regex that matches", () => {
        // `addTaskToRoutineSection` would match /Task/ first, and what you want to
        // check is the routine the task went into.
        expect(destinationFor("addTaskToRoutineSection")?.route).toBe("/routines");
        expect(destinationFor("addHabitToRoutineSection")?.route).toBe("/routines");
    });

    it("sends micro-task writes to the focus screen, not to the tasks page", () => {
        // Every one of these has "Task" in its name and none of them is about a task.
        // `/Task/` matched them all and the card offered a trip to /tasks to look for
        // something that was never going to be there.
        for (const tool of [
            "addMicroTask",
            "toggleMicroTask",
            "pinMicroTask",
            "deleteMicroTask",
            "reorderMicroTasks",
        ]) {
            expect(destinationFor(tool)?.route).toBe("/focus");
        }
    });

    it("has no destination for tools without a screen", () => {
        expect(destinationFor("updateGlobalContext")).toBeNull();
        expect(destinationFor(undefined)).toBeNull();
        // A read is a chip, so it has nothing to open either.
        expect(destinationFor("getItemMicroTasks")).toBeNull();
        expect(destinationFor("getFocusDay")).toBeNull();
    });
});

describe("diagram tools", () => {
    const diagram: DiagramSpec = {
        v: 1,
        kind: "CYCLE",
        title: "Build, measure, learn",
        nodes: [
            { id: "n1", label: "Build", detail: null, tone: "ACCENT" },
            { id: "n2", label: "Measure", detail: null, tone: "NEUTRAL" },
            { id: "n3", label: "Learn", detail: null, tone: "SUCCESS" },
        ],
        links: [],
    };

    test("showDiagram draws the diagram inline, from the AI's own knowledge, with no plain chip", () => {
        renderWithProviders(<AgentSegments segments={[tool({ tool: "showDiagram", diagram })]} onInternalLink={vi.fn()} />);

        const card = screen.getByTestId("agent-diagram-card");
        expect(card).toHaveTextContent("Build, measure, learn");
        expect(screen.getByRole("img")).toHaveAttribute("aria-label", expect.stringContaining("Build; Measure; Learn"));
        expect(screen.getByTestId("agent-diagram-source")).toHaveTextContent("DiagramFromAi");
        expect(screen.queryByText("AgentTool.showDiagram")).toBeNull();
    });

    test("Save to notebook finds a page and appends the diagram to it", async () => {
        vi.mocked(searchPages).mockResolvedValue({
            success: [{ id: "p9", title: "Lean startup", icon: null, kind: "PAGE", topicId: "t1", topicTitle: "Product" }],
        });
        vi.mocked(appendDiagramToPage).mockResolvedValue({ success: { id: "p9", title: "Lean startup" } as never });
        vi.mocked(getNotebookHome).mockResolvedValue({ success: undefined });
        renderWithProviders(<AgentSegments segments={[tool({ tool: "showDiagram", diagram })]} onInternalLink={vi.fn()} />);

        fireEvent.click(screen.getByTestId("agent-diagram-save"));
        fireEvent.change(screen.getByTestId("diagram-page-search"), { target: { value: "lean" } });
        fireEvent.click(await screen.findByTestId("diagram-page-option"));

        await waitFor(() => expect(appendDiagramToPage).toHaveBeenCalledWith("p9", diagram, expect.any(Function)));
        await waitFor(() => expect(screen.queryByTestId("diagram-page-picker")).toBeNull());
    });

    test("addStudyDiagram is a card with a preview, the page's name and the way there", async () => {
        const onInternalLink = vi.fn();
        renderWithProviders(
            <AgentSegments
                segments={[tool({ tool: "addStudyDiagram", diagram, pageId: "p9", pageTitle: "Lean startup" })]}
                onInternalLink={onInternalLink}
            />
        );

        const card = screen.getByTestId("agent-diagram-added");
        expect(card).toHaveTextContent("DiagramToolAdded");
        expect(card.querySelector('svg[role="img"]')).not.toBeNull();

        await userEvent.click(screen.getByTestId("agent-diagram-open"));
        expect(onInternalLink).toHaveBeenCalledWith("/notebook/p9");
    });

    test("a diagram tool still running, or one that failed, stays a chip", () => {
        renderWithProviders(
            <AgentSegments segments={[tool({ tool: "showDiagram", status: "started" }), tool({ tool: "addStudyDiagram", error: "no page" })]} />
        );

        expect(screen.queryByTestId("agent-diagram-card")).toBeNull();
        expect(screen.queryByTestId("agent-diagram-added")).toBeNull();
        expect(screen.getByText("AgentTool.showDiagram")).toBeInTheDocument();
    });
});

/**
 * A tool that queued something for the person's OK. The segment carries only the id of the
 * approval; the card is whatever the queue says about it now, in the store the tray in the
 * assistant's panel and the count on the bubble read too.
 */
describe("a tool that queued an approval", () => {
    const queued = (over: Partial<agentSegment> = {}) =>
        tool({ tool: "queueEmail", domains: ["approvals"], approvalId: "ap-mail", ...over });

    beforeEach(() => {
        vi.clearAllMocks();
        resetConnectionsStore();
        vi.mocked(getApprovals).mockResolvedValue({ success: { pending: [mailApproval()], recent: [] } });
        vi.mocked(getAgentHome).mockResolvedValue({ success: homeOf(1) });
    });

    test("draws the approval card in the conversation, with its two buttons", async () => {
        renderWithProviders(<AgentSegments segments={[queued()]} onInternalLink={vi.fn()} />);

        const card = await screen.findByTestId("approval-card");
        expect(card).toHaveAttribute("data-approval-id", "ap-mail");
        expect(card).toHaveAttribute("data-status", "PENDING");
        expect(screen.getByTestId("approval-approve")).toBeEnabled();
        expect(screen.getByTestId("approval-reject")).toBeEnabled();
    });

    /** Approving in the chat settles it for the tray and the nav count as well. */
    test("approving in the chat settles it in the shared queue", async () => {
        vi.mocked(approveApproval).mockResolvedValue({
            success: mailApproval({ status: "DONE", link: "https://mail.google.com/mail/#sent/1" }),
        });
        renderWithProviders(<AgentSegments segments={[queued()]} onInternalLink={vi.fn()} />);

        fireEvent.click(await screen.findByTestId("approval-approve"));

        await waitFor(() => expect(screen.getByTestId("approval-card")).toHaveAttribute("data-status", "DONE"));
        expect(approveApproval).toHaveBeenCalledWith("ap-mail", expect.any(Function));
        const state = getConnectionsState();
        expect(state.approvals?.pending).toEqual([]);
        expect(state.approvals?.recent.map((approval) => approval.id)).toEqual(["ap-mail"]);
        expect(state.home?.pendingApprovals).toBe(0);
    });

    /**
     * An old conversation, read again long after: the card shows how it ended, and offers
     * nothing to press. The state is the queue's, never a copy taken when the tool ran.
     */
    test("shows how an approval ended when the conversation is read again later", async () => {
        vi.mocked(getApprovals).mockResolvedValue({
            success: { pending: [], recent: [mailApproval({ status: "REJECTED" })] },
        });
        renderWithProviders(<AgentSegments segments={[queued()]} onInternalLink={vi.fn()} />);

        const card = await screen.findByTestId("approval-card");
        expect(card).toHaveAttribute("data-status", "REJECTED");
        expect(screen.queryByTestId("approval-approve")).not.toBeInTheDocument();
    });

    test("a result inside Beyou closes the panel on its way, like every other link in a turn", async () => {
        vi.mocked(getApprovals).mockResolvedValue({
            success: {
                pending: [],
                recent: [eventApproval({ id: "ap-mail", status: "DONE", link: "/calendar?date=2026-12-11" })],
            },
        });
        const onInternalLink = vi.fn();
        renderWithProviders(<AgentSegments segments={[queued()]} onInternalLink={onInternalLink} />);

        await userEvent.click(await screen.findByTestId("approval-link"));

        expect(onInternalLink).toHaveBeenCalledWith("/calendar?date=2026-12-11");
    });

    test("stays the tool's chip while the tool is still running, and when it failed", async () => {
        renderWithProviders(
            <AgentSegments
                segments={[queued({ status: "started" }), queued({ error: "boom" })]}
                onInternalLink={vi.fn()}
            />
        );

        expect(screen.getAllByText(/AgentTool\.queueEmail/)).toHaveLength(2);
        await waitFor(() => expect(getApprovals).not.toHaveBeenCalled());
        expect(screen.queryByTestId("approval-card")).not.toBeInTheDocument();
    });

    /**
     * The queue only keeps a week of decided approvals. An id it no longer holds gets one
     * fresh read, then the chip with a line saying it was settled long ago. One read, however
     * many times the bubble re-renders.
     */
    test("falls back to the chip for an approval the queue no longer holds, after one fresh read", async () => {
        vi.mocked(getApprovals).mockResolvedValue({ success: { pending: [], recent: [] } });
        const view = renderWithProviders(<AgentSegments segments={[queued()]} onInternalLink={vi.fn()} />);

        expect(await screen.findByText("ApprovalOld")).toBeInTheDocument();
        expect(screen.getByText(/AgentTool\.queueEmail/)).toBeInTheDocument();
        expect(screen.queryByTestId("approval-card")).not.toBeInTheDocument();
        // Once for the store's first read, once more because the id was not in it.
        expect(getApprovals).toHaveBeenCalledTimes(2);

        view.rerender(<AgentSegments segments={[queued()]} onInternalLink={vi.fn()} />);
        await screen.findByText("ApprovalOld");
        expect(getApprovals).toHaveBeenCalledTimes(2);
    });

    /** The tool hands over its id during the turn, before anything told the queue to read. */
    test("finds an approval queued a moment ago with that one fresh read", async () => {
        vi.mocked(getApprovals)
            .mockResolvedValueOnce({ success: { pending: [], recent: [] } })
            .mockResolvedValue({ success: { pending: [mailApproval()], recent: [] } });
        renderWithProviders(<AgentSegments segments={[queued()]} onInternalLink={vi.fn()} />);

        expect(await screen.findByTestId("approval-card")).toHaveAttribute("data-status", "PENDING");
        expect(screen.queryByText("ApprovalOld")).not.toBeInTheDocument();
    });
});
