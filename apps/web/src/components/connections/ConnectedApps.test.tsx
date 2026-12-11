/**
 * Connected apps: what the assistant may do in Google, per source, and whether it may look on
 * its own.
 *
 * The block never decides what Google has allowed. It asks the server for a level, and when the
 * server answers that Google has not given permission for it, the block sends the person to
 * Google with the levels they wanted. Leaving the app is `leaveTo`, mocked here, so a test can
 * read the address the browser would have gone to.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "react-toastify";
import {
    disconnectGoogle,
    getAgentHome,
    getApprovals,
    getConnections,
    runAgentPass,
    setAgentProactive,
    setGoogleSourceLevel,
    startGoogleConnection,
} from "@beyou/api/connections/connectionsApi";
import type { AgentHome, Connections } from "@beyou/types/connections/connections";
import { renderWithProviders } from "../../test/test-utils";
import { connectedWith, homeOf, notConnected } from "../../test/connectionsFixtures";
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
}));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../../utils/leaveTo", () => ({ leaveTo: vi.fn() }));

const GOOGLE_URL = "https://accounts.google.com/o/oauth2/v2/auth?state=gconn.w.abc";

const serve = (connections: Connections, home: AgentHome = homeOf()) => {
    vi.mocked(getConnections).mockResolvedValue({ success: connections });
    vi.mocked(getApprovals).mockResolvedValue({ success: { pending: [], recent: [] } });
    vi.mocked(getAgentHome).mockResolvedValue({ success: home });
};

const level = (source: string, value: string) => screen.getByTestId(`connections-level-${source}-${value}`);

beforeEach(() => {
    vi.clearAllMocks();
    resetConnectionsStore();
    vi.mocked(startGoogleConnection).mockResolvedValue({ success: { authUrl: GOOGLE_URL } });
});

describe("ConnectedApps, before Google is connected", () => {
    /**
     * A first connection asks Google for reading only, on both sources. Acting is something
     * the person turns on later, per source, and each time it costs a new trip to Google.
     */
    it("starts the trip to Google asking to read both, and leaves for the address it was given", async () => {
        serve(notConnected());
        renderWithProviders(<ConnectedApps />);

        const connect = await screen.findByTestId("connections-connect");
        expect(screen.getByTestId("connected-apps")).toHaveAttribute("data-connected", "false");
        expect(level("GOOGLE_CALENDAR", "READ")).toBeChecked();
        expect(level("GMAIL", "READ")).toBeChecked();
        expect(leaveTo).not.toHaveBeenCalled();

        fireEvent.click(connect);

        await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(GOOGLE_URL));
        expect(startGoogleConnection).toHaveBeenCalledTimes(1);
        expect(startGoogleConnection).toHaveBeenCalledWith(
            { calendar: "READ", gmail: "READ", client: "WEB" },
            expect.any(Function),
        );
    });

    it("asks Google for the levels picked before connecting, without telling the server yet", async () => {
        serve(notConnected());
        renderWithProviders(<ConnectedApps />);
        await screen.findByTestId("connections-connect");

        fireEvent.click(level("GOOGLE_CALENDAR", "ACT"));
        fireEvent.click(level("GMAIL", "OFF"));
        expect(screen.getByTestId("connections-detail-GMAIL")).toHaveTextContent("ConnectionsDetailGMAIL_OFF");
        expect(setGoogleSourceLevel).not.toHaveBeenCalled();

        fireEvent.click(screen.getByTestId("connections-connect"));

        await waitFor(() => expect(leaveTo).toHaveBeenCalledTimes(1));
        expect(startGoogleConnection).toHaveBeenCalledWith(
            { calendar: "ACT", gmail: "OFF", client: "WEB" },
            expect.any(Function),
        );
    });

    it("will not start a trip that asks Google for nothing", async () => {
        serve(notConnected());
        renderWithProviders(<ConnectedApps />);
        await screen.findByTestId("connections-connect");

        fireEvent.click(level("GOOGLE_CALENDAR", "OFF"));
        fireEvent.click(level("GMAIL", "OFF"));

        expect(screen.getByTestId("connections-connect")).toBeDisabled();
        expect(screen.getByTestId("connections-pick-one")).toHaveTextContent("ConnectionsPickOne");
    });

    it("stays on the page and says so when the trip cannot start", async () => {
        serve(notConnected());
        vi.mocked(startGoogleConnection).mockResolvedValue({ error: { errorKey: "CONNECTION_UNAVAILABLE" } });
        renderWithProviders(<ConnectedApps />);

        fireEvent.click(await screen.findByTestId("connections-connect"));

        await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
        expect(leaveTo).not.toHaveBeenCalled();
        expect(screen.getByTestId("connections-connect")).toBeEnabled();
    });

    /** What is read from Google goes to the same AI services as a chat, and the block says so. */
    it("carries the privacy notice and the warning Google shows on the way", async () => {
        serve(notConnected());
        renderWithProviders(<ConnectedApps />);

        expect(await screen.findByTestId("connections-privacy-notice")).toHaveTextContent("ConnectionsPrivacyNotice");
        expect(screen.getByTestId("connections-google-warning")).toHaveTextContent("ConnectionsGoogleWarning");
    });

    it("says nothing can be connected when the server has no Google client", async () => {
        serve(notConnected(false));
        renderWithProviders(<ConnectedApps />);

        expect(await screen.findByTestId("connections-unavailable")).toHaveTextContent("ConnectionsUnavailable");
        expect(screen.queryByTestId("connections-connect")).not.toBeInTheDocument();
    });

    it("says the connections could not be read, and reads them again on request", async () => {
        vi.mocked(getConnections).mockResolvedValue({ error: { message: "down" } });
        vi.mocked(getApprovals).mockResolvedValue({ success: { pending: [], recent: [] } });
        vi.mocked(getAgentHome).mockResolvedValue({ success: homeOf() });
        renderWithProviders(<ConnectedApps />);

        const failed = await screen.findByTestId("connections-failed");
        vi.mocked(getConnections).mockResolvedValue({ success: notConnected() });
        fireEvent.click(within(failed).getByRole("button", { name: "TryAgain" }));

        expect(await screen.findByTestId("connections-connect")).toBeInTheDocument();
    });
});

describe("ConnectedApps, connected", () => {
    it("shows the account and the level in effect for each source", async () => {
        serve(connectedWith("ACT", "READ"));
        renderWithProviders(<ConnectedApps />);

        expect(await screen.findByTestId("connections-account")).toHaveTextContent("ConnectionsConnectedAs");
        expect(screen.getByTestId("connected-apps")).toHaveAttribute("data-connected", "true");
        expect(screen.getByTestId("connections-level-GOOGLE_CALENDAR")).toHaveAttribute("data-level", "ACT");
        expect(screen.getByTestId("connections-level-GMAIL")).toHaveAttribute("data-level", "READ");
        expect(screen.queryByTestId("connections-connect")).not.toBeInTheDocument();
        expect(screen.queryByTestId("connections-reconnect-notice")).not.toBeInTheDocument();
    });

    it("saves a level Google already allows, with no trip", async () => {
        serve(connectedWith("ACT", "READ"));
        vi.mocked(setGoogleSourceLevel).mockResolvedValue({ success: connectedWith("OFF", "READ") });
        renderWithProviders(<ConnectedApps />);
        await screen.findByTestId("connections-account");

        fireEvent.click(level("GOOGLE_CALENDAR", "OFF"));

        await waitFor(() =>
            expect(screen.getByTestId("connections-level-GOOGLE_CALENDAR")).toHaveAttribute("data-level", "OFF"),
        );
        expect(setGoogleSourceLevel).toHaveBeenCalledWith("GOOGLE_CALENDAR", "OFF", expect.any(Function));
        expect(startGoogleConnection).not.toHaveBeenCalled();
        expect(leaveTo).not.toHaveBeenCalled();
    });

    /**
     * The path that needs Google again. Reading mail was allowed; sending was never asked for.
     * The server answers 409 CONNECTION_CONSENT_NEEDED, and the block starts a trip carrying
     * the level that was just picked next to the other source's level as it stands. A trip that
     * forgot the other source would have Google drop the permission it already gave.
     */
    it("goes to Google for a level it has not allowed yet, with the wanted levels", async () => {
        serve(connectedWith("ACT", "READ"));
        vi.mocked(setGoogleSourceLevel).mockResolvedValue({ error: { errorKey: "CONNECTION_CONSENT_NEEDED" } });
        renderWithProviders(<ConnectedApps />);
        await screen.findByTestId("connections-account");

        fireEvent.click(level("GMAIL", "ACT"));

        await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(GOOGLE_URL));
        expect(setGoogleSourceLevel).toHaveBeenCalledWith("GMAIL", "ACT", expect.any(Function));
        expect(startGoogleConnection).toHaveBeenCalledWith(
            { calendar: "ACT", gmail: "ACT", client: "WEB" },
            expect.any(Function),
        );
        expect(toast.info).toHaveBeenCalledWith("ConnectionsConsentNeeded");
        expect(toast.error).not.toHaveBeenCalled();
        // Nothing changed yet: the level shown is still the one in effect.
        expect(screen.getByTestId("connections-level-GMAIL")).toHaveAttribute("data-level", "READ");
    });

    it("keeps the level and says why when the server refuses it for another reason", async () => {
        serve(connectedWith("READ", "READ"));
        vi.mocked(setGoogleSourceLevel).mockResolvedValue({ error: { errorKey: "GOOGLE_API_DISABLED" } });
        renderWithProviders(<ConnectedApps />);
        await screen.findByTestId("connections-account");

        fireEvent.click(level("GMAIL", "OFF"));

        await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
        expect(startGoogleConnection).not.toHaveBeenCalled();
        expect(screen.getByTestId("connections-level-GMAIL")).toHaveAttribute("data-level", "READ");
    });

    /**
     * Disconnecting revokes the grant at Google and deletes what Beyou stored. Not something
     * to do on one stray press: the button only opens the question.
     */
    it("asks before disconnecting, and Cancel leaves everything as it was", async () => {
        serve(connectedWith("READ", "READ"));
        renderWithProviders(<ConnectedApps />);

        fireEvent.click(await screen.findByTestId("connections-disconnect"));

        const dialog = await screen.findByRole("dialog", { name: "ConnectionsDisconnectConfirmTitle" });
        expect(within(dialog).getByText("ConnectionsDisconnectConfirmBody")).toBeInTheDocument();
        expect(disconnectGoogle).not.toHaveBeenCalled();

        fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
        expect(disconnectGoogle).not.toHaveBeenCalled();
        expect(screen.getByTestId("connected-apps")).toHaveAttribute("data-connected", "true");
    });

    it("disconnects once confirmed, and goes back to offering a connection", async () => {
        serve(connectedWith("ACT", "ACT"));
        vi.mocked(disconnectGoogle).mockResolvedValue({ success: notConnected() });
        renderWithProviders(<ConnectedApps />);

        fireEvent.click(await screen.findByTestId("connections-disconnect"));
        fireEvent.click(await screen.findByTestId("connections-disconnect-confirm"));

        expect(await screen.findByTestId("connections-connect")).toBeInTheDocument();
        expect(disconnectGoogle).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId("connected-apps")).toHaveAttribute("data-connected", "false");
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(toast.success).toHaveBeenCalledWith("ConnectionsDisconnected");
        // The next connection starts from reading again, not from the levels that were just dropped.
        expect(level("GOOGLE_CALENDAR", "READ")).toBeChecked();
        expect(level("GMAIL", "READ")).toBeChecked();
    });

    it("keeps the connection on screen when disconnecting fails", async () => {
        serve(connectedWith("READ", "READ"));
        vi.mocked(disconnectGoogle).mockResolvedValue({ error: { errorKey: "GOOGLE_REQUEST_FAILED" } });
        renderWithProviders(<ConnectedApps />);

        fireEvent.click(await screen.findByTestId("connections-disconnect"));
        fireEvent.click(await screen.findByTestId("connections-disconnect-confirm"));

        await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
        expect(screen.getByTestId("connected-apps")).toHaveAttribute("data-connected", "true");
    });

    /** Google can drop a grant on its own. The levels stay; the person connects again. */
    it("asks to connect again when Google refused the stored grant, with the levels it had", async () => {
        serve(connectedWith("ACT", "READ", { needsReconnect: true }));
        renderWithProviders(<ConnectedApps />);

        const notice = await screen.findByTestId("connections-reconnect-notice");
        expect(notice).toHaveTextContent("ConnectionsNeedsReconnect");

        fireEvent.click(screen.getByTestId("connections-reconnect"));

        await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(GOOGLE_URL));
        expect(startGoogleConnection).toHaveBeenCalledWith(
            { calendar: "ACT", gmail: "READ", client: "WEB" },
            expect.any(Function),
        );
    });
});

describe("ConnectedApps, the assistant looking on its own", () => {
    it("is off until switched on, and Run now only shows once it is on", async () => {
        serve(connectedWith("READ", "READ"), homeOf(0, { enabled: false }));
        vi.mocked(setAgentProactive).mockResolvedValue({ success: homeOf(0, { enabled: true }) });
        renderWithProviders(<ConnectedApps />);

        const toggle = await screen.findByTestId("proactive-switch");
        expect(toggle).toHaveAttribute("aria-checked", "false");
        expect(screen.queryByTestId("proactive-run")).not.toBeInTheDocument();

        fireEvent.click(toggle);

        await waitFor(() => expect(screen.getByTestId("proactive-switch")).toHaveAttribute("aria-checked", "true"));
        expect(setAgentProactive).toHaveBeenCalledWith(true, expect.any(Function));
        expect(screen.getByTestId("proactive-run")).toBeInTheDocument();
        expect(screen.getByTestId("proactive-last-run")).toHaveTextContent("ProactiveNeverRan");
    });

    it("runs a pass on request and says how it ended", async () => {
        serve(connectedWith("READ", "READ"), homeOf(0, { enabled: true }));
        vi.mocked(runAgentPass).mockResolvedValue({
            success: { outcome: "QUIET", home: homeOf(0, { enabled: true, lastRunAt: "2026-12-10T08:00:00Z" }) },
        });
        renderWithProviders(<ConnectedApps />);

        fireEvent.click(await screen.findByTestId("proactive-run"));

        const outcome = await screen.findByTestId("proactive-outcome");
        expect(outcome).toHaveAttribute("data-outcome", "QUIET");
        expect(outcome).toHaveTextContent("ProactiveOutcomeQUIET");
        expect(screen.getByTestId("proactive-last-run")).toHaveTextContent("ProactiveLastRun");
    });

    /** A pass that left a note may have queued proposals with it: the queue is read again. */
    it("reads the queue again after a pass that left a note", async () => {
        serve(connectedWith("READ", "READ"), homeOf(0, { enabled: true }));
        vi.mocked(runAgentPass).mockResolvedValue({
            success: { outcome: "POSTED", home: homeOf(1, { enabled: true, unread: true }) },
        });
        renderWithProviders(<ConnectedApps />);

        fireEvent.click(await screen.findByTestId("proactive-run"));
        await screen.findByTestId("proactive-outcome");

        await waitFor(() => expect(getApprovals).toHaveBeenCalledTimes(2));
    });

    it("cannot be switched on while there is nothing it could read, and can always be switched off", async () => {
        serve(notConnected(), homeOf(0, { available: false, enabled: false }));
        const first = renderWithProviders(<ConnectedApps />);
        expect(await screen.findByTestId("proactive-switch")).toBeDisabled();
        expect(screen.getByTestId("proactive")).toHaveTextContent("ProactiveUnavailable");
        first.unmount();

        resetConnectionsStore();
        serve(notConnected(), homeOf(0, { available: false, enabled: true }));
        renderWithProviders(<ConnectedApps />);
        expect(await screen.findByTestId("proactive-switch")).toBeEnabled();
        expect(screen.queryByTestId("proactive-run")).not.toBeInTheDocument();
    });
});
