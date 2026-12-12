/**
 * Notion in Connected apps.
 *
 * The block is drawn only when the server's answer carries `notion`. Notion's own screen has
 * no reading-only choice, so a connected account may be set to any level without a second
 * trip, and the level is the whole limit. Leaving the app is `leaveTo`, mocked here, so a test
 * reads where the browser would have gone.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "react-toastify";
import {
    disconnectBefree,
    disconnectGoogle,
    disconnectNotion,
    getAgentHome,
    getApprovals,
    getConnections,
    setBefreeLevel,
    setGoogleSourceLevel,
    setNotionLevel,
    startBefreeConnection,
    startGoogleConnection,
    startNotionConnection,
} from "@beyou/api/connections/connectionsApi";
import type { Connections } from "@beyou/types/connections/connections";
import { renderWithProviders } from "../../test/test-utils";
import {
    befreeAt,
    connectedWith,
    homeOf,
    notConnected,
    notionAt,
    notionOffered,
    withBefree,
    withNotion,
} from "../../test/connectionsFixtures";
import { leaveTo } from "../../utils/leaveTo";
import ConnectedApps from "./ConnectedApps";
import { resetConnectionsStore } from "./connectionsStore";

vi.mock("@beyou/api/connections/connectionsApi", () => ({
    getConnections: vi.fn(),
    getApprovals: vi.fn(),
    getAgentHome: vi.fn(),
    startGoogleConnection: vi.fn(),
    setGoogleSourceLevel: vi.fn(),
    disconnectGoogle: vi.fn(),
    setAgentProactive: vi.fn(),
    runAgentPass: vi.fn(),
    startBefreeConnection: vi.fn(),
    setBefreeLevel: vi.fn(),
    disconnectBefree: vi.fn(),
    startNotionConnection: vi.fn(),
    setNotionLevel: vi.fn(),
    disconnectNotion: vi.fn(),
}));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../../utils/leaveTo", () => ({ leaveTo: vi.fn() }));

const NOTION_URL = "https://mcp.notion.example/authorize?state=ntconn.w.abc";

const serve = (connections: Connections) => {
    vi.mocked(getConnections).mockResolvedValue({ success: connections });
    vi.mocked(getApprovals).mockResolvedValue({ success: { pending: [], recent: [] } });
    vi.mocked(getAgentHome).mockResolvedValue({ success: homeOf() });
};

const level = (value: string) => screen.getByTestId(`connections-level-NOTION-${value}`);

beforeEach(() => {
    vi.clearAllMocks();
    resetConnectionsStore();
    vi.mocked(startNotionConnection).mockResolvedValue({ success: { authUrl: NOTION_URL } });
});

describe("Notion, for an account that is not shown it", () => {
    it("draws nothing when the server's answer has no Notion", async () => {
        serve(notConnected());
        renderWithProviders(<ConnectedApps />);

        await screen.findByTestId("connections-connect");

        expect(screen.queryByTestId("notion-app")).toBeNull();
        expect(screen.getByTestId("connections-privacy-notice")).toHaveTextContent("ConnectionsPrivacyNotice");
    });

    it("draws nothing for an explicit null either", async () => {
        serve({ ...connectedWith("READ", "READ"), notion: null });
        renderWithProviders(<ConnectedApps />);

        await screen.findByTestId("connections-disconnect");

        expect(screen.queryByTestId("notion-app")).toBeNull();
    });
});

describe("Notion, before it is connected", () => {
    it("offers reading and acting, with nothing to switch off yet, and starts the trip asking to read", async () => {
        serve(withNotion(notConnected(), notionOffered()));
        renderWithProviders(<ConnectedApps />);

        const connect = await screen.findByTestId("notion-connect");
        expect(screen.getByTestId("notion-app")).toHaveAttribute("data-connected", "false");
        expect(screen.getByTestId("notion-status")).toHaveTextContent("NotionDetail");
        expect(level("READ")).toBeChecked();
        expect(screen.queryByTestId("connections-level-NOTION-OFF")).toBeNull();
        expect(screen.getByTestId("notion-hint")).toHaveTextContent("NotionConnectHint");

        fireEvent.click(connect);

        await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(NOTION_URL));
        expect(startNotionConnection).toHaveBeenCalledWith("READ", expect.any(Function));
        expect(startGoogleConnection).not.toHaveBeenCalled();
        expect(startBefreeConnection).not.toHaveBeenCalled();
    });

    it("asks for acting when that was picked first, without telling the server before the trip", async () => {
        serve(withNotion(notConnected(), notionOffered()));
        renderWithProviders(<ConnectedApps />);
        await screen.findByTestId("notion-connect");

        fireEvent.click(level("ACT"));
        expect(screen.getByTestId("connections-detail-NOTION")).toHaveTextContent("ConnectionsDetailNOTION_ACT");
        expect(setNotionLevel).not.toHaveBeenCalled();

        fireEvent.click(screen.getByTestId("notion-connect"));

        await waitFor(() => expect(leaveTo).toHaveBeenCalledTimes(1));
        expect(startNotionConnection).toHaveBeenCalledWith("ACT", expect.any(Function));
    });

    it("says in Notion's words why a trip did not start, and stays on the page", async () => {
        vi.mocked(startNotionConnection).mockResolvedValue({ error: { errorKey: "CONNECTION_UNAVAILABLE" } });
        serve(withNotion(notConnected(), notionOffered()));
        renderWithProviders(<ConnectedApps />);

        fireEvent.click(await screen.findByTestId("notion-connect"));

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith("NOTION_CONNECTION_UNAVAILABLE"));
        expect(leaveTo).not.toHaveBeenCalled();
        expect(screen.getByTestId("notion-connect")).toBeEnabled();
    });

    it("is offered on a server that cannot connect Google at all", async () => {
        serve(withNotion(notConnected(false), notionOffered()));
        renderWithProviders(<ConnectedApps />);

        expect(await screen.findByTestId("notion-connect")).toBeEnabled();
        expect(screen.getByTestId("connections-unavailable")).toBeInTheDocument();
    });
});

describe("Notion, connected", () => {
    it("names the workspace, shows the level with all three choices, and saves a change through the server", async () => {
        serve(withNotion(notConnected(), notionAt("READ")));
        vi.mocked(setNotionLevel).mockResolvedValue({ success: withNotion(notConnected(), notionAt("ACT")) });
        renderWithProviders(<ConnectedApps />);

        await screen.findByTestId("notion-disconnect");
        expect(screen.getByTestId("notion-app")).toHaveAttribute("data-connected", "true");
        expect(screen.getByTestId("notion-status")).toHaveTextContent("NotionConnectedTo");
        expect(level("READ")).toBeChecked();
        expect(level("OFF")).toBeInTheDocument();
        expect(screen.queryByTestId("notion-hint")).toBeNull();
        expect(screen.getByTestId("connections-privacy-notice")).toHaveTextContent("ConnectionsPrivacyNoticeWithNotion");

        fireEvent.click(level("ACT"));

        // Reading to acting needs no second trip: Notion's screen never limited it to reading.
        await waitFor(() => expect(level("ACT")).toBeChecked());
        expect(setNotionLevel).toHaveBeenCalledWith("ACT", expect.any(Function));
        expect(setGoogleSourceLevel).not.toHaveBeenCalled();
        expect(setBefreeLevel).not.toHaveBeenCalled();
        expect(leaveTo).not.toHaveBeenCalled();
    });

    it("says so plainly when Notion gave the workspace no name", async () => {
        serve(withNotion(notConnected(), notionAt("READ", { workspace: null })));
        renderWithProviders(<ConnectedApps />);

        await screen.findByTestId("notion-disconnect");

        expect(screen.getByTestId("notion-status")).toHaveTextContent(/^NotionConnected$/);
    });

    it("says a refused change in Notion's words, since the shared keys name Google", async () => {
        serve(withNotion(notConnected(), notionAt("READ")));
        vi.mocked(setNotionLevel).mockResolvedValue({ error: { errorKey: "CONNECTION_NOT_CONNECTED" } });
        renderWithProviders(<ConnectedApps />);
        await screen.findByTestId("notion-disconnect");

        fireEvent.click(level("OFF"));

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith("NOTION_CONNECTION_NOT_CONNECTED"));
        expect(level("READ")).toBeChecked();
        expect(leaveTo).not.toHaveBeenCalled();
    });

    it("offers to connect again when Notion stopped taking the grant, asking for the level it had", async () => {
        serve(withNotion(notConnected(), notionAt("ACT", { needsReconnect: true })));
        renderWithProviders(<ConnectedApps />);

        const notice = await screen.findByTestId("notion-reconnect-notice");
        expect(notice).toHaveTextContent("NotionNeedsReconnect");

        fireEvent.click(within(notice).getByTestId("notion-reconnect"));

        await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(NOTION_URL));
        expect(startNotionConnection).toHaveBeenCalledWith("ACT", expect.any(Function));
    });

    it("disconnects only after the person confirms, and leaves Google and beFree as they were", async () => {
        const before = withNotion(withBefree(connectedWith("READ", "READ"), befreeAt("READ")), notionAt("READ"));
        serve(before);
        vi.mocked(disconnectNotion).mockResolvedValue({ success: withNotion(before, notionOffered()) });
        renderWithProviders(<ConnectedApps />);

        fireEvent.click(await screen.findByTestId("notion-disconnect"));
        expect(disconnectNotion).not.toHaveBeenCalled();
        expect(screen.getByText("NotionDisconnectConfirmTitle")).toBeInTheDocument();

        fireEvent.click(screen.getByTestId("notion-disconnect-confirm"));

        await screen.findByTestId("notion-connect");
        expect(disconnectNotion).toHaveBeenCalledTimes(1);
        expect(disconnectGoogle).not.toHaveBeenCalled();
        expect(disconnectBefree).not.toHaveBeenCalled();
        expect(toast.success).toHaveBeenCalledWith("NotionDisconnected");
        expect(screen.getByTestId("connected-apps")).toHaveAttribute("data-connected", "true");
        expect(screen.getByTestId("befree-app")).toHaveAttribute("data-connected", "true");
    });

    it("names both in the notice when beFree and Notion are connected together", async () => {
        serve(withNotion(withBefree(notConnected(), befreeAt("READ")), notionAt("READ")));
        renderWithProviders(<ConnectedApps />);

        await screen.findByTestId("notion-disconnect");

        expect(screen.getByTestId("connections-privacy-notice")).toHaveTextContent(
            "ConnectionsPrivacyNoticeWithBefreeAndNotion",
        );
    });
});
