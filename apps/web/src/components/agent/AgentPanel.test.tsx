/**
 * The assistant's panel: one conversation in two sizes, and what it carries besides the thread.
 *
 * The thread itself is `useAgentChat`, answered here with an empty list. These tests are about
 * the rest: the size button and Escape, the note the assistant left on its own, the call to
 * connect Google, the tray of things waiting for a yes or a no, and the way in to Connected
 * apps. All of it used to sit on a page of its own (`/assistant`); the panel draws it in both
 * sizes now, so a person never has to leave the page they are on to reach it.
 */
import { useState } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { toast } from "react-toastify";
import { getAgentChats, getAgentMessages } from "@beyou/api/agent/agentChats";
import {
    getAgentHome,
    getApprovals,
    getConnections,
    markAgentHomeSeen,
    startGoogleConnection,
} from "@beyou/api/connections/connectionsApi";
import type { AgentHome, Approval, Connections } from "@beyou/types/connections/connections";
import { renderWithProviders } from "../../test/test-utils";
import { connectedWith, eventApproval, homeOf, mailApproval, notConnected } from "../../test/connectionsFixtures";
import { getConnectionsState, resetConnectionsStore } from "../connections/connectionsStore";
import { leaveTo } from "../../utils/leaveTo";
import AgentPanel from "./AgentPanel";

vi.mock("@beyou/api/connections/connectionsApi", () => ({
    getConnections: vi.fn(),
    getApprovals: vi.fn(),
    getAgentHome: vi.fn(),
    markAgentHomeSeen: vi.fn(),
    startGoogleConnection: vi.fn(),
    approveApproval: vi.fn(),
    rejectApproval: vi.fn(),
    setGoogleSourceLevel: vi.fn(),
    disconnectGoogle: vi.fn(),
    setAgentProactive: vi.fn(),
    runAgentPass: vi.fn(),
}));
vi.mock("@beyou/api/agent/agentChats", () => ({
    getAgentChats: vi.fn(),
    getAgentMessages: vi.fn(),
    createAgentChat: vi.fn(),
    deleteAgentChat: vi.fn(),
    deleteAllAgentChats: vi.fn(),
    renameAgentChat: vi.fn(),
}));
vi.mock("@beyou/api/agent/agentStream", () => ({ streamAgentMessage: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../../utils/leaveTo", () => ({ leaveTo: vi.fn() }));
// A wide screen, where the panel is a side column and only full screen covers the page.
vi.mock("../../hooks/useIsDesktop", () => ({ useIsDesktop: () => true }));

const GOOGLE_URL = "https://accounts.google.com/o/oauth2/v2/auth?state=gconn.w.abc";
const DISMISSED_KEY = "beyou-dismissed:assistant-connect-google";

const serve = ({
    connections = connectedWith("READ", "READ"),
    home = homeOf(),
    pending = [],
}: { connections?: Connections; home?: AgentHome; pending?: Approval[] } = {}) => {
    vi.mocked(getConnections).mockResolvedValue({ success: connections });
    vi.mocked(getApprovals).mockResolvedValue({ success: { pending, recent: [] } });
    vi.mocked(getAgentHome).mockResolvedValue({ success: home });
};

/** Counts the times the panel asked to be closed. The exit animation keeps it drawn a while. */
const closed = vi.fn();

/** The page under the panel, so a test can say whether a link moved the person. */
function Where() {
    return <span data-testid="where">{useLocation().pathname}</span>;
}

/** The widget's part: it owns whether the panel is open and in which size. */
function Harness({ startFull = false }: { startFull?: boolean }) {
    const [open, setOpen] = useState(true);
    const [fullScreen, setFullScreen] = useState(startFull);
    return (
        <>
            <Where />
            <button type="button" onClick={() => setOpen(true)}>
                bubble
            </button>
            <AgentPanel
                open={open}
                onClose={() => {
                    closed();
                    setOpen(false);
                }}
                fullScreen={fullScreen}
                onToggleFullScreen={() => setFullScreen((current) => !current)}
            />
        </>
    );
}

const open = (startFull = false) => renderWithProviders(<Harness startFull={startFull} />, { route: "/habits" });

/**
 * The panel is up and its three reads have landed. An assertion that something is NOT shown
 * means nothing before this: the panel shows nothing while it is still asking.
 */
const settled = async () => {
    await screen.findByTestId("assistant-panel");
    await waitFor(() => {
        const state = getConnectionsState();
        expect(state.connections).not.toBeNull();
        expect(state.approvals).not.toBeNull();
        expect(state.home).not.toBeNull();
    });
};

beforeAll(() => {
    // jsdom has no layout: the thread's "scroll to the last message" has nothing to call.
    Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
    vi.clearAllMocks();
    resetConnectionsStore();
    window.localStorage.removeItem(DISMISSED_KEY);
    document.body.style.overflow = "";
    vi.mocked(getAgentChats).mockResolvedValue({ success: [] });
    vi.mocked(getAgentMessages).mockResolvedValue({ success: [] });
    vi.mocked(startGoogleConnection).mockResolvedValue({ success: { authUrl: GOOGLE_URL } });
    serve();
});

describe("Assistant panel, its two sizes", () => {
    it("opens as a side panel that leaves the page alone", async () => {
        open();

        const panel = await screen.findByTestId("assistant-panel");
        expect(panel).toHaveAttribute("data-fullscreen", "false");
        expect(panel).not.toHaveAttribute("aria-modal");
        expect(panel.className).toContain("lg:w-[520px]");
        expect(screen.getByRole("heading", { level: 2, name: "AiAssistant" })).toBeInTheDocument();
        expect(screen.getByText("AgentEmptyTitle")).toBeInTheDocument();
        // A side column on a wide screen: the page beside it still scrolls.
        expect(document.body.style.overflow).toBe("");
    });

    it("grows to the whole screen from the header and shrinks back from the same button", async () => {
        open();
        await screen.findByTestId("assistant-panel");

        fireEvent.click(screen.getByRole("button", { name: "AssistantFullScreen" }));

        const panel = screen.getByTestId("assistant-panel");
        expect(panel).toHaveAttribute("data-fullscreen", "true");
        expect(panel).toHaveAttribute("aria-modal", "true");
        expect(panel.className).toContain("inset-0");
        expect(panel.className).not.toContain("lg:w-[520px]");
        // The roomy size speaks of mail and calendar too.
        expect(screen.getByText("AssistantEmptyTitle")).toBeInTheDocument();
        // It covers the page, so the page must not scroll under it.
        expect(document.body.style.overflow).toBe("hidden");
        // Still the same dialog, with its way out.
        expect(screen.getByRole("button", { name: "CloseAssistant" })).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "AssistantExitFullScreen" }));

        expect(screen.getByTestId("assistant-panel")).toHaveAttribute("data-fullscreen", "false");
        expect(document.body.style.overflow).toBe("");
    });

    /** Escape steps back one size at a time, and never closes two things with one press. */
    it("leaves full screen on the first Escape and closes on the second", async () => {
        open(true);
        await screen.findByTestId("assistant-panel");

        fireEvent.keyDown(window, { key: "Escape" });
        expect(screen.getByTestId("assistant-panel")).toHaveAttribute("data-fullscreen", "false");

        fireEvent.keyDown(window, { key: "Escape" });
        await waitFor(() => expect(screen.queryByTestId("assistant-panel")).not.toBeInTheDocument());
    });

    it("leaves Escape to Connected apps while that dialog is open", async () => {
        open(true);
        fireEvent.click(await screen.findByTestId("assistant-connections-open"));
        await screen.findByRole("dialog", { name: "ConnectionsTitle" });

        fireEvent.keyDown(window, { key: "Escape" });

        // The panel did not move: still open, still full screen.
        expect(screen.getByTestId("assistant-panel")).toHaveAttribute("data-fullscreen", "true");
    });

    it("leaves the room to the conversation when nothing is waiting", async () => {
        open();

        await settled();
        expect(screen.queryByTestId("assistant-above")).not.toBeInTheDocument();
        expect(screen.queryByTestId("approvals-tray")).not.toBeInTheDocument();
        expect(screen.queryByTestId("assistant-connect")).not.toBeInTheDocument();
        expect(screen.queryByTestId("assistant-unread-note")).not.toBeInTheDocument();
    });
});

/**
 * Replies from the hours when the chat had a page of its own link `/assistant` for the tray
 * and for Connected apps. That address is this panel, so the link stays put. Any other page
 * link still closes the panel on its way, so the person sees what they went to look at.
 */
describe("Assistant panel, links in a reply", () => {
    const reply = "Answer them under [Waiting for you](/assistant?from=chat), or see [your routines](/routines).";

    beforeEach(() => {
        vi.mocked(getAgentChats).mockResolvedValue({
            success: [{ id: "chat-last", title: "Yesterday", createdAt: "", updatedAt: "" }],
        });
        vi.mocked(getAgentMessages).mockResolvedValue({
            success: [{ role: "ASSISTANT", segments: [{ type: "text", text: reply }] }],
        });
    });

    it("stays open on a link to the assistant itself", async () => {
        open();
        await settled();

        fireEvent.click(await screen.findByText("Waiting for you"));

        expect(closed).not.toHaveBeenCalled();
        expect(screen.getByTestId("where")).toHaveTextContent("/habits");
    });

    it("closes on its way to any other page", async () => {
        open();
        await settled();

        fireEvent.click(await screen.findByText("your routines"));

        expect(closed).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId("where")).toHaveTextContent("/routines");
    });
});

describe.each([
    ["the side panel", false],
    ["full screen", true],
])("Assistant panel, above the thread in %s", (_size, startFull) => {
    it("shows what is waiting for the person, counted", async () => {
        serve({ pending: [mailApproval(), eventApproval()], home: homeOf(2) });
        open(startFull);

        const above = within(await screen.findByTestId("assistant-above"));
        expect(await above.findByTestId("approvals-tray-title")).toHaveAttribute("data-count", "2");
        expect(above.getAllByTestId("approval-card")).toHaveLength(2);
    });

    /**
     * While Google is not connected the panel says what connecting would give, next to the
     * line about where the data goes. The button asks Google for reading only.
     */
    it("offers to connect Google, with the privacy notice, and starts the trip for reading both", async () => {
        serve({ connections: notConnected() });
        open(startFull);

        const call = within(await screen.findByTestId("assistant-connect"));
        expect(call.getByRole("heading", { name: "AssistantConnectTitle" })).toBeInTheDocument();
        expect(call.getByTestId("assistant-connect-privacy")).toHaveTextContent("ConnectionsPrivacyNotice");

        fireEvent.click(call.getByTestId("assistant-connect-google"));

        await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(GOOGLE_URL));
        expect(startGoogleConnection).toHaveBeenCalledWith(
            { calendar: "READ", gmail: "READ", client: "WEB" },
            expect.any(Function),
        );
    });

    it("opens Connected apps in a dialog from the header", async () => {
        open(startFull);

        fireEvent.click(await screen.findByTestId("assistant-connections-open"));

        const dialog = await screen.findByRole("dialog", { name: "ConnectionsTitle" });
        expect(await within(dialog).findByTestId("connected-apps")).toHaveAttribute("data-connected", "true");
        expect(within(dialog).getByTestId("connections-account")).toBeInTheDocument();

        fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "ConnectionsTitle" })).not.toBeInTheDocument());
        expect(screen.getByTestId("assistant-panel")).toBeInTheDocument();
    });
});

describe("Assistant panel, the call to connect and the note", () => {
    it("does not offer a connection that is already made, or that this server cannot make", async () => {
        const first = open();
        await settled();
        expect(getConnectionsState().connections?.google.connected).toBe(true);
        expect(screen.queryByTestId("assistant-connect")).not.toBeInTheDocument();
        first.unmount();

        resetConnectionsStore();
        serve({ connections: notConnected(false) });
        open();
        await settled();
        expect(getConnectionsState().connections?.available).toBe(false);
        expect(screen.queryByTestId("assistant-connect")).not.toBeInTheDocument();
    });

    it("stops offering once dismissed, on this visit and the next", async () => {
        serve({ connections: notConnected() });
        const first = open();

        fireEvent.click(await screen.findByTestId("assistant-connect-dismiss"));
        expect(screen.queryByTestId("assistant-connect")).not.toBeInTheDocument();
        await settled();
        first.unmount();

        resetConnectionsStore();
        open();
        await settled();
        expect(getConnectionsState().connections?.google.connected).toBe(false);
        expect(screen.queryByTestId("assistant-connect")).not.toBeInTheDocument();
        // Dismissing the invitation is not refusing the feature: the header still leads there.
        expect(screen.getByTestId("assistant-connections-open")).toBeInTheDocument();
    });

    it("stays and says why when the trip to Google cannot start", async () => {
        serve({ connections: notConnected() });
        vi.mocked(startGoogleConnection).mockResolvedValue({ error: { errorKey: "CONNECTION_UNAVAILABLE" } });
        open();

        fireEvent.click(await screen.findByTestId("assistant-connect-google"));

        await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
        expect(leaveTo).not.toHaveBeenCalled();
        expect(screen.getByTestId("assistant-connect-google")).toBeEnabled();
    });

    /**
     * The assistant's own pass leaves its notes in one conversation. The banner opens that
     * conversation, not the one last talked in, and tells the server the note was seen, so the
     * dot on the bubble goes out on every device.
     */
    it("opens the assistant's note and marks it seen", async () => {
        vi.mocked(getAgentChats).mockResolvedValue({
            success: [{ id: "chat-last", title: "Yesterday", createdAt: "", updatedAt: "" }],
        });
        serve({ home: homeOf(0, { enabled: true, unread: true, updatesChatId: "chat-updates" }) });
        vi.mocked(markAgentHomeSeen).mockResolvedValue({
            success: homeOf(0, { enabled: true, unread: false, updatesChatId: "chat-updates" }),
        });
        open();

        const banner = await screen.findByTestId("assistant-unread-note");
        expect(banner).toHaveTextContent("ProactiveUnreadBanner");
        await waitFor(() => expect(getAgentMessages).toHaveBeenCalledWith("chat-last", expect.any(Function)));
        // The pass opened its conversation after the list was read: the list is read again.
        vi.mocked(getAgentChats).mockResolvedValue({
            success: [
                { id: "chat-updates", title: "Updates", createdAt: "", updatedAt: "" },
                { id: "chat-last", title: "Yesterday", createdAt: "", updatedAt: "" },
            ],
        });

        fireEvent.click(screen.getByTestId("assistant-unread-open"));

        await waitFor(() => expect(getAgentMessages).toHaveBeenCalledWith("chat-updates", expect.any(Function)));
        await waitFor(() => expect(screen.queryByTestId("assistant-unread-note")).not.toBeInTheDocument());
        expect(markAgentHomeSeen).toHaveBeenCalledTimes(1);
        expect(await screen.findByText("Updates")).toBeInTheDocument();
        expect(getAgentChats).toHaveBeenCalledTimes(2);
    });

    it("shows no banner while there is nothing unread", async () => {
        serve({ home: homeOf(0, { enabled: true, unread: false, updatesChatId: "chat-updates" }) });
        open();

        await settled();
        expect(screen.queryByTestId("assistant-unread-note")).not.toBeInTheDocument();
    });

    /** The pass runs while nobody is looking, and Google can drop a grant at any time. */
    it("reads the queue and the connections again every time it is opened", async () => {
        open();
        // Until the first read has landed. A second open that starts while one is still in
        // flight shares it, which is not the case this test is about.
        await settled();
        expect(getApprovals).toHaveBeenCalledTimes(1);
        expect(getConnections).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole("button", { name: "CloseAssistant" }));
        await waitFor(() => expect(screen.queryByTestId("assistant-panel")).not.toBeInTheDocument());
        fireEvent.click(screen.getByRole("button", { name: "bubble" }));

        await screen.findByTestId("assistant-panel");
        await waitFor(() => expect(getApprovals).toHaveBeenCalledTimes(2));
        expect(getConnections).toHaveBeenCalledTimes(2);
        expect(getAgentHome).toHaveBeenCalledTimes(2);
    });
});
