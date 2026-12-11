/**
 * beFree in Connected apps: the finance ledger an administrator's account can connect.
 *
 * The block is drawn only when the server's answer carries `befree`. What the person allowed
 * on beFree's own screen is the ceiling, and the server is the one that knows it: the block
 * asks for a level, and on 409 `CONNECTION_CONSENT_NEEDED` it sends the person to beFree.
 * Leaving the app is `leaveTo`, mocked here, so a test reads where the browser would have gone.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "react-toastify";
import {
    disconnectBefree,
    disconnectGoogle,
    getAgentHome,
    getApprovals,
    getConnections,
    setBefreeLevel,
    setGoogleSourceLevel,
    startBefreeConnection,
    startGoogleConnection,
} from "@beyou/api/connections/connectionsApi";
import type { Connections } from "@beyou/types/connections/connections";
import { renderWithProviders } from "../../test/test-utils";
import {
    befreeAt,
    befreeOffered,
    connectedWith,
    homeOf,
    notConnected,
    withBefree,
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
}));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../../utils/leaveTo", () => ({ leaveTo: vi.fn() }));

const BEFREE_URL = "https://befree.example/oauth/authorize?state=bfconn.w.abc";

const serve = (connections: Connections) => {
    vi.mocked(getConnections).mockResolvedValue({ success: connections });
    vi.mocked(getApprovals).mockResolvedValue({ success: { pending: [], recent: [] } });
    vi.mocked(getAgentHome).mockResolvedValue({ success: homeOf() });
};

const level = (value: string) => screen.getByTestId(`connections-level-BEFREE-${value}`);

beforeEach(() => {
    vi.clearAllMocks();
    resetConnectionsStore();
    vi.mocked(startBefreeConnection).mockResolvedValue({ success: { authUrl: BEFREE_URL } });
});

describe("beFree, for an account that is not shown it", () => {
    it("draws nothing when the server's answer has no beFree", async () => {
        serve(notConnected());
        renderWithProviders(<ConnectedApps />);

        await screen.findByTestId("connections-connect");

        expect(screen.queryByTestId("befree-app")).toBeNull();
        expect(screen.getByTestId("connections-privacy-notice")).toHaveTextContent("ConnectionsPrivacyNotice");
    });

    it("draws nothing for an explicit null either", async () => {
        serve({ ...connectedWith("READ", "READ"), befree: null });
        renderWithProviders(<ConnectedApps />);

        await screen.findByTestId("connections-disconnect");

        expect(screen.queryByTestId("befree-app")).toBeNull();
    });
});

describe("beFree, before it is connected", () => {
    it("offers reading and acting, with nothing to switch off yet, and starts the trip asking to read", async () => {
        serve(withBefree(notConnected(), befreeOffered()));
        renderWithProviders(<ConnectedApps />);

        const connect = await screen.findByTestId("befree-connect");
        expect(screen.getByTestId("befree-app")).toHaveAttribute("data-connected", "false");
        expect(screen.getByTestId("befree-status")).toHaveTextContent("BefreeDetail");
        expect(level("READ")).toBeChecked();
        expect(screen.queryByTestId("connections-level-BEFREE-OFF")).toBeNull();
        expect(screen.getByTestId("befree-hint")).toHaveTextContent("BefreeConnectHint");

        fireEvent.click(connect);

        await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(BEFREE_URL));
        expect(startBefreeConnection).toHaveBeenCalledWith("READ", expect.any(Function));
        expect(startGoogleConnection).not.toHaveBeenCalled();
    });

    it("asks for acting when that was picked first, without telling the server before the trip", async () => {
        serve(withBefree(notConnected(), befreeOffered()));
        renderWithProviders(<ConnectedApps />);
        await screen.findByTestId("befree-connect");

        fireEvent.click(level("ACT"));
        expect(screen.getByTestId("connections-detail-BEFREE")).toHaveTextContent("ConnectionsDetailBEFREE_ACT");
        expect(setBefreeLevel).not.toHaveBeenCalled();

        fireEvent.click(screen.getByTestId("befree-connect"));

        await waitFor(() => expect(leaveTo).toHaveBeenCalledTimes(1));
        expect(startBefreeConnection).toHaveBeenCalledWith("ACT", expect.any(Function));
    });

    it("says in beFree's words why a trip did not start, and stays on the page", async () => {
        vi.mocked(startBefreeConnection).mockResolvedValue({ error: { errorKey: "BEFREE_UNREACHABLE" } });
        serve(withBefree(notConnected(), befreeOffered()));
        renderWithProviders(<ConnectedApps />);

        fireEvent.click(await screen.findByTestId("befree-connect"));

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith("BEFREE_UNREACHABLE"));
        expect(leaveTo).not.toHaveBeenCalled();
        expect(screen.getByTestId("befree-connect")).toBeEnabled();
    });

    it("is offered on a server that cannot connect Google at all", async () => {
        serve(withBefree(notConnected(false), befreeOffered()));
        renderWithProviders(<ConnectedApps />);

        expect(await screen.findByTestId("befree-connect")).toBeEnabled();
        expect(screen.getByTestId("connections-unavailable")).toBeInTheDocument();
    });
});

describe("beFree, connected", () => {
    it("shows the level in effect with all three choices, and saves a change through the server", async () => {
        serve(withBefree(notConnected(), befreeAt("ACT")));
        vi.mocked(setBefreeLevel).mockResolvedValue({ success: withBefree(notConnected(), befreeAt("READ", true)) });
        renderWithProviders(<ConnectedApps />);

        await screen.findByTestId("befree-disconnect");
        expect(screen.getByTestId("befree-app")).toHaveAttribute("data-connected", "true");
        expect(screen.getByTestId("befree-status")).toHaveTextContent("BefreeConnected");
        expect(level("ACT")).toBeChecked();
        expect(level("OFF")).toBeInTheDocument();
        expect(screen.queryByTestId("befree-hint")).toBeNull();
        expect(screen.getByTestId("connections-privacy-notice")).toHaveTextContent("ConnectionsPrivacyNoticeWithBefree");

        fireEvent.click(level("READ"));

        await waitFor(() => expect(level("READ")).toBeChecked());
        expect(setBefreeLevel).toHaveBeenCalledWith("READ", expect.any(Function));
        expect(setGoogleSourceLevel).not.toHaveBeenCalled();
        expect(leaveTo).not.toHaveBeenCalled();
    });

    it("goes to beFree when the level asked for was never allowed there", async () => {
        serve(withBefree(notConnected(), befreeAt("READ")));
        vi.mocked(setBefreeLevel).mockResolvedValue({ error: { errorKey: "CONNECTION_CONSENT_NEEDED" } });
        renderWithProviders(<ConnectedApps />);
        await screen.findByTestId("befree-disconnect");

        fireEvent.click(level("ACT"));

        await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(BEFREE_URL));
        expect(startBefreeConnection).toHaveBeenCalledWith("ACT", expect.any(Function));
        expect(toast.info).toHaveBeenCalledWith("BefreeConsentNeeded");
        expect(toast.error).not.toHaveBeenCalled();
    });

    it("says a refused change in beFree's words, since the shared keys name Google", async () => {
        serve(withBefree(notConnected(), befreeAt("READ")));
        vi.mocked(setBefreeLevel).mockResolvedValue({ error: { errorKey: "CONNECTION_NOT_CONNECTED" } });
        renderWithProviders(<ConnectedApps />);
        await screen.findByTestId("befree-disconnect");

        fireEvent.click(level("OFF"));

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith("BEFREE_CONNECTION_NOT_CONNECTED"));
        expect(level("READ")).toBeChecked();
    });

    it("offers to connect again when beFree stopped taking the grant, asking for the level it had", async () => {
        serve(withBefree(notConnected(), befreeAt("ACT", true, { needsReconnect: true })));
        renderWithProviders(<ConnectedApps />);

        const notice = await screen.findByTestId("befree-reconnect-notice");
        expect(notice).toHaveTextContent("BefreeNeedsReconnect");

        fireEvent.click(within(notice).getByTestId("befree-reconnect"));

        await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(BEFREE_URL));
        expect(startBefreeConnection).toHaveBeenCalledWith("ACT", expect.any(Function));
    });

    it("disconnects only after the person confirms, and leaves Google as it was", async () => {
        serve(withBefree(connectedWith("READ", "READ"), befreeAt("READ")));
        vi.mocked(disconnectBefree).mockResolvedValue({
            success: withBefree(connectedWith("READ", "READ"), befreeOffered()),
        });
        renderWithProviders(<ConnectedApps />);

        fireEvent.click(await screen.findByTestId("befree-disconnect"));
        expect(disconnectBefree).not.toHaveBeenCalled();
        expect(screen.getByText("BefreeDisconnectConfirmTitle")).toBeInTheDocument();

        fireEvent.click(screen.getByTestId("befree-disconnect-confirm"));

        await screen.findByTestId("befree-connect");
        expect(disconnectBefree).toHaveBeenCalledTimes(1);
        expect(disconnectGoogle).not.toHaveBeenCalled();
        expect(toast.success).toHaveBeenCalledWith("BefreeDisconnected");
        expect(screen.getByTestId("connected-apps")).toHaveAttribute("data-connected", "true");
    });
});
