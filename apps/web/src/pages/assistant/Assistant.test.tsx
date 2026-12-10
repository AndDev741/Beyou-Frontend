/**
 * /assistant: the chat as a page, and the first screen after signing in.
 *
 * What the page adds to the conversation sits above the thread, and these tests are about
 * that: the note the assistant left on its own, the call to connect Google, the tray of things
 * waiting for a yes or a no, and the way in to Connected apps. The chat itself is the side
 * panel's (`useAgentChat`), answered here with an empty list.
 */
import { Route, Routes, useLocation } from "react-router-dom";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "react-toastify";
import { getAgentChats, getAgentMessages } from "@beyou/api/agent/agentChats";
import {
    getAgentHome,
    getApprovals,
    getConnections,
    markAgentHomeSeen,
    startGoogleConnection,
} from "@beyou/api/connections/connectionsApi";
import { tutorialCompletedEnter } from "@beyou/state/user/perfilSlice";
import type { AgentHome, Approval, Connections } from "@beyou/types/connections/connections";
import store from "../../redux/store";
import { renderWithProviders } from "../../test/test-utils";
import { connectedWith, eventApproval, homeOf, mailApproval, notConnected } from "../../test/connectionsFixtures";
import { getConnectionsState, resetConnectionsStore } from "../../components/connections/connectionsStore";
import { leaveTo } from "../../utils/leaveTo";
import Assistant from "./Assistant";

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
vi.mock("../../components/useAuthGuard", () => ({ default: () => {} }));

const GOOGLE_URL = "https://accounts.google.com/o/oauth2/v2/auth?state=gconn.w.abc";
const DISMISSED_KEY = "beyou-dismissed:assistant-connect-google";

function Address() {
    const { pathname, search } = useLocation();
    return <p data-testid="address">{`${pathname}${search}`}</p>;
}

const serve = ({
    connections = connectedWith("READ", "READ"),
    home = homeOf(),
    pending = [],
}: { connections?: Connections; home?: AgentHome; pending?: Approval[] } = {}) => {
    vi.mocked(getConnections).mockResolvedValue({ success: connections });
    vi.mocked(getApprovals).mockResolvedValue({ success: { pending, recent: [] } });
    vi.mocked(getAgentHome).mockResolvedValue({ success: home });
};

const open = (route = "/assistant") =>
    renderWithProviders(
        <Routes>
            <Route
                path="/assistant"
                element={
                    <>
                        <Assistant />
                        <Address />
                    </>
                }
            />
            <Route path="/dashboard" element={<p data-testid="dashboard-route" />} />
        </Routes>,
        { route },
    );

/**
 * The page is up and its three reads have landed. An assertion that something is NOT shown
 * means nothing before this: the page shows nothing while it is still asking.
 */
const settled = async () => {
    await screen.findByTestId("assistant-page");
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
    store.dispatch(tutorialCompletedEnter(true));
    vi.mocked(getAgentChats).mockResolvedValue({ success: [] });
    vi.mocked(getAgentMessages).mockResolvedValue({ success: [] });
    vi.mocked(startGoogleConnection).mockResolvedValue({ success: { authUrl: GOOGLE_URL } });
    serve();
});

afterAll(() => {
    store.dispatch(tutorialCompletedEnter(false));
});

describe("Assistant page, the gate", () => {
    /**
     * The tutorial is anchored on the dashboard and the assistant is hidden until it is done.
     * A new account that reaches /assistant by any road (a typed address, a stale bookmark)
     * goes to the dashboard, and the chat is not even read.
     */
    it("sends an account that has not finished the tutorial to the dashboard", async () => {
        store.dispatch(tutorialCompletedEnter(false));

        open();

        expect(await screen.findByTestId("dashboard-route")).toBeInTheDocument();
        expect(screen.queryByTestId("assistant-page")).not.toBeInTheDocument();
        expect(getAgentChats).not.toHaveBeenCalled();
        expect(getApprovals).not.toHaveBeenCalled();
    });

    it("is the chat as a page once the tutorial is done", async () => {
        open();

        expect(await screen.findByTestId("assistant-page")).toBeInTheDocument();
        expect(screen.getByRole("heading", { level: 1, name: "AssistantPageTitle" })).toBeInTheDocument();
        expect(screen.getByText("AssistantEmptyTitle")).toBeInTheDocument();
        // The panel's own way out has no place on a page.
        expect(screen.queryByRole("button", { name: "CloseAssistant" })).not.toBeInTheDocument();
        expect(screen.queryByTestId("dashboard-route")).not.toBeInTheDocument();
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

describe("Assistant page, above the thread", () => {
    it("shows what is waiting for the person, counted", async () => {
        serve({ pending: [mailApproval(), eventApproval()], home: homeOf(2) });
        open();

        const above = within(await screen.findByTestId("assistant-above"));
        expect(await above.findByTestId("approvals-tray-title")).toHaveAttribute("data-count", "2");
        expect(above.getAllByTestId("approval-card")).toHaveLength(2);
    });

    /**
     * While Google is not connected the page says what connecting would give, next to the line
     * about where the data goes. The button asks Google for reading only.
     */
    it("offers to connect Google, with the privacy notice, and starts the trip for reading both", async () => {
        serve({ connections: notConnected() });
        open();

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
     * dot on the nav goes out on every device.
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
});

describe("Assistant page, Connected apps and the return from Google", () => {
    it("opens Connected apps in a dialog from the header", async () => {
        open();

        fireEvent.click(await screen.findByTestId("assistant-connections-open"));

        const dialog = await screen.findByRole("dialog", { name: "ConnectionsTitle" });
        expect(await within(dialog).findByTestId("connected-apps")).toHaveAttribute("data-connected", "true");
        expect(within(dialog).getByTestId("connections-account")).toBeInTheDocument();

        fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    });

    /**
     * The return from Google lands here with `?connected=google`. It is said once and the
     * address is cleaned, so a reload or the back button does not announce it again.
     */
    it("confirms a fresh connection once and cleans the address", async () => {
        open("/assistant?connected=google");

        await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent(/^\/assistant$/));
        expect(toast.success).toHaveBeenCalledTimes(1);
        expect(toast.success).toHaveBeenCalledWith("AssistantConnectedOnce", { toastId: "google-connected" });
    });

    it("says nothing about a connection on an ordinary visit", async () => {
        open();

        await settled();
        expect(toast.success).not.toHaveBeenCalled();
    });

    /** The pass runs while nobody is looking, and Google can drop a grant at any time. */
    it("reads the queue and the connections again on every visit", async () => {
        const first = open();
        // Until the first read has landed. A second visit that starts while one is still in
        // flight shares it, which is not the case this test is about.
        await settled();
        expect(getApprovals).toHaveBeenCalledTimes(1);
        expect(getConnections).toHaveBeenCalledTimes(1);
        first.unmount();

        open();
        await screen.findByTestId("assistant-page");
        await waitFor(() => expect(getApprovals).toHaveBeenCalledTimes(2));
        expect(getConnections).toHaveBeenCalledTimes(2);
        expect(getAgentHome).toHaveBeenCalledTimes(2);
    });
});
