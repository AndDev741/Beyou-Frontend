/**
 * The assistant's bubble and the panel behind it.
 *
 * There is one assistant, on every page. The bubble opens its panel, the panel has a full
 * screen size the person switches to and that is remembered, and the `/assistant` address is a
 * way to ask for that size from a link. The bubble also carries the count of what is waiting.
 */
import { Route, Routes, useLocation } from "react-router-dom";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { toast } from "react-toastify";
import { getAgentHome, getApprovals } from "@beyou/api/connections/connectionsApi";
import type { AgentHome, Approval } from "@beyou/types/connections/connections";
import { tutorialCompletedEnter } from "@beyou/state/user/perfilSlice";
import store from "../../redux/store";
import { renderWithProviders } from "../../test/test-utils";
import { resetConnectionsStore } from "../connections/connectionsStore";
import { openAgentPanel } from "./agentPanelBus";
import AgentWidget from "./AgentWidget";
import AssistantRedirect from "./assistantRoute";

vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

vi.mock("@beyou/api/connections/connectionsApi", () => ({
    getApprovals: vi.fn(),
    getAgentHome: vi.fn(),
}));

// The panel is the whole chat. A stub that says whether it is open, in which size, and that can
// press the size button is all this needs.
vi.mock("./AgentPanel", () => ({
    default: ({
        open,
        fullScreen,
        onToggleFullScreen,
        onClose,
    }: {
        open: boolean;
        fullScreen: boolean;
        onToggleFullScreen: () => void;
        onClose: () => void;
    }) => (
        <div data-testid="agent-panel" data-open={open} data-fullscreen={fullScreen}>
            <button type="button" onClick={onToggleFullScreen}>
                toggle-size
            </button>
            <button type="button" onClick={onClose}>
                close-panel
            </button>
        </div>
    ),
}));

const home = (patch: Partial<AgentHome["proactive"]> = {}, pendingApprovals = 0): AgentHome => ({
    pendingApprovals,
    proactive: { available: true, enabled: false, lastRunAt: null, updatesChatId: null, unread: false, ...patch },
});

function Where() {
    const location = useLocation();
    return (
        <p data-testid="where" data-state={JSON.stringify(location.state)}>
            {location.pathname}
            {location.search}
        </p>
    );
}

/** The widget beside the routes it works with, as ProtectedRoute mounts it beside the pages. */
const openAt = (route: string) =>
    renderWithProviders(
        <>
            <AgentWidget />
            <Where />
            <Routes>
                <Route path="/assistant" element={<AssistantRedirect />} />
                <Route path="*" element={null} />
            </Routes>
        </>,
        { route },
    );

beforeEach(() => {
    window.localStorage.clear();
    vi.mocked(toast.success).mockClear();
    resetConnectionsStore();
    vi.mocked(getApprovals).mockResolvedValue({ success: { pending: [], recent: [] } });
    vi.mocked(getAgentHome).mockResolvedValue({ success: home() });
    store.dispatch(tutorialCompletedEnter(true));
});

afterAll(() => {
    store.dispatch(tutorialCompletedEnter(false));
});

describe("AgentWidget", () => {
    it("opens the panel from the bubble, in the side size", async () => {
        openAt("/dashboard");

        fireEvent.click(screen.getByRole("button", { name: "OpenAssistant" }));

        const panel = await screen.findByTestId("agent-panel");
        expect(panel).toHaveAttribute("data-open", "true");
        expect(panel).toHaveAttribute("data-fullscreen", "false");
        // The chat owns that corner while it is open.
        expect(screen.queryByRole("button", { name: "OpenAssistant" })).not.toBeInTheDocument();
    });

    it("opens from the bottom bar's event too, on any page", async () => {
        openAt("/habits");

        act(() => openAgentPanel());

        expect(await screen.findByTestId("agent-panel")).toHaveAttribute("data-open", "true");
    });

    it("remembers the size the person chose, across a close and a new visit", async () => {
        const first = openAt("/dashboard");
        fireEvent.click(screen.getByRole("button", { name: "OpenAssistant" }));
        await screen.findByTestId("agent-panel");

        fireEvent.click(screen.getByRole("button", { name: "toggle-size" }));
        expect(screen.getByTestId("agent-panel")).toHaveAttribute("data-fullscreen", "true");

        // Closed and opened again: still full screen.
        fireEvent.click(screen.getByRole("button", { name: "close-panel" }));
        fireEvent.click(screen.getByRole("button", { name: "OpenAssistant" }));
        expect(screen.getByTestId("agent-panel")).toHaveAttribute("data-fullscreen", "true");

        // A new page load reads the same choice.
        first.unmount();
        openAt("/dashboard");
        fireEvent.click(screen.getByRole("button", { name: "OpenAssistant" }));
        expect(await screen.findByTestId("agent-panel")).toHaveAttribute("data-fullscreen", "true");

        // And the button takes it back.
        fireEvent.click(screen.getByRole("button", { name: "toggle-size" }));
        expect(screen.getByTestId("agent-panel")).toHaveAttribute("data-fullscreen", "false");
        expect(window.localStorage.getItem("beyou-assistant-fullscreen")).toBe("0");
    });

    /**
     * `/assistant` has no page. It lands on the dashboard and the panel opens in full screen.
     * The request is spent: the address keeps no trace of it, so a reload does not open the
     * assistant again, and the size the person chose for the bubble is left alone.
     */
    it("turns the /assistant address into the dashboard with the panel in full screen", async () => {
        openAt("/assistant");

        const panel = await screen.findByTestId("agent-panel");
        expect(panel).toHaveAttribute("data-open", "true");
        expect(panel).toHaveAttribute("data-fullscreen", "true");
        await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/dashboard"));
        await waitFor(() => expect(screen.getByTestId("where")).toHaveAttribute("data-state", "null"));
        expect(window.localStorage.getItem("beyou-assistant-fullscreen")).toBeNull();
        expect(toast.success).not.toHaveBeenCalled();
    });

    it("says once that Google is connected when the return from Google lands on /assistant", async () => {
        openAt("/assistant?connected=google");

        await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/dashboard$/));
        expect(toast.success).toHaveBeenCalledTimes(1);
        expect(toast.success).toHaveBeenCalledWith("AssistantConnectedOnce", { toastId: "google-connected" });
        expect(await screen.findByTestId("agent-panel")).toHaveAttribute("data-fullscreen", "true");
    });

    it("says once that beFree is connected when the return from beFree lands on /assistant", async () => {
        openAt("/assistant?connected=befree");

        await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/dashboard$/));
        expect(toast.success).toHaveBeenCalledTimes(1);
        expect(toast.success).toHaveBeenCalledWith("AssistantBefreeConnectedOnce", { toastId: "befree-connected" });
    });

    it("says once that Notion is connected when the return from Notion lands on /assistant", async () => {
        openAt("/assistant?connected=notion");

        await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/dashboard$/));
        expect(toast.success).toHaveBeenCalledTimes(1);
        expect(toast.success).toHaveBeenCalledWith("AssistantNotionConnectedOnce", { toastId: "notion-connected" });
    });

    it("says nothing for a `connected` value it does not know", async () => {
        openAt("/assistant?connected=toString");

        await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/dashboard$/));
        expect(toast.success).not.toHaveBeenCalled();
    });

    it("counts what is waiting on the bubble, and says so in its name", async () => {
        const waiting = [{ id: "a-1" }, { id: "a-2" }, { id: "a-3" }] as unknown as Approval[];
        vi.mocked(getApprovals).mockResolvedValue({ success: { pending: waiting, recent: [] } });
        vi.mocked(getAgentHome).mockResolvedValue({ success: home({}, 3) });
        openAt("/dashboard");

        const badge = await screen.findByTestId("assistant-badge");
        expect(badge).toHaveTextContent("3");
        expect(screen.getByRole("button", { name: "NavAssistantWaiting" })).toContainElement(badge);
    });

    it("shows a bare dot for a note nobody opened, and nothing when all is quiet", async () => {
        vi.mocked(getAgentHome).mockResolvedValue({ success: home({ unread: true }) });
        const first = openAt("/dashboard");
        const badge = await screen.findByTestId("assistant-badge");
        expect(badge).toHaveTextContent("");
        expect(badge).toHaveAttribute("data-count", "0");
        first.unmount();

        resetConnectionsStore();
        vi.mocked(getAgentHome).mockResolvedValue({ success: home() });
        openAt("/dashboard");
        expect(await screen.findByRole("button", { name: "OpenAssistant" })).toBeInTheDocument();
        await waitFor(() => expect(getAgentHome).toHaveBeenCalledTimes(2));
        expect(screen.queryByTestId("assistant-badge")).not.toBeInTheDocument();
    });

    it("stays out of the way everywhere until the tutorial is done, /assistant included", async () => {
        store.dispatch(tutorialCompletedEnter(false));
        openAt("/assistant");

        // The address still resolves to the dashboard, where the tutorial is anchored.
        await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/dashboard"));
        await waitFor(() => expect(screen.getByTestId("where")).toHaveAttribute("data-state", "null"));
        expect(screen.queryByRole("button", { name: "OpenAssistant" })).not.toBeInTheDocument();
        act(() => openAgentPanel());
        expect(screen.queryByTestId("agent-panel")).not.toBeInTheDocument();
    });
});
