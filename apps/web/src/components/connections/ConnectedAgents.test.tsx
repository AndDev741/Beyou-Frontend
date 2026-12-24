/** The outside agents under Connected apps: the address to paste, who was let in, and ending it. */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { toast } from "react-toastify";
import { disconnectAgent, getConnectedAgents } from "@beyou/api/connections/agentsApi";
import type { ConnectedAgent, ConnectedAgents as Agents } from "@beyou/types/connections/connections";
import { renderWithProviders } from "../../test/test-utils";
import ConnectedAgents from "./ConnectedAgents";

vi.mock("@beyou/api/connections/agentsApi", () => ({ getConnectedAgents: vi.fn(), disconnectAgent: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const ADDRESS = "https://api.example/api/v1/mcp";
const claude: ConnectedAgent = {
    id: "a1",
    app: "Claude",
    write: true,
    outsideApps: false,
    connectedAt: "2026-12-24T10:00:00Z",
    lastUsedAt: null,
};
const listOf = (...agents: ConnectedAgent[]): Agents => ({ address: ADDRESS, agents });
const draw = () => renderWithProviders(<ConnectedAgents formatInstant={() => "24 Dec"} />);

beforeEach(() => vi.clearAllMocks());

it("shows the address and copies it", async () => {
    vi.mocked(getConnectedAgents).mockResolvedValue({ success: listOf() });
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    draw();

    expect(await screen.findByTestId("agents-address")).toHaveValue(ADDRESS);
    expect(screen.queryByTestId("agent-row")).toBeNull();
    fireEvent.click(screen.getByTestId("agents-copy"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("AgentsCopied"));
    expect(writeText).toHaveBeenCalledWith(ADDRESS);
    vi.unstubAllGlobals();
});

it("lists an agent with how far it was let in, and ends it only after a yes", async () => {
    vi.mocked(getConnectedAgents).mockResolvedValue({ success: listOf(claude) });
    vi.mocked(disconnectAgent).mockResolvedValue({ success: listOf() });
    draw();

    expect(await screen.findByTestId("agent-row")).toHaveTextContent("Claude");
    expect(screen.getByTestId("agent-access")).toHaveTextContent("AgentsWrite");
    fireEvent.click(screen.getByTestId("agent-disconnect"));
    expect(disconnectAgent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("agent-disconnect-confirm"));

    await waitFor(() => expect(screen.queryByTestId("agent-row")).toBeNull());
    expect(disconnectAgent).toHaveBeenCalledWith("a1", expect.any(Function));
});

it("reads the list again when the agent was already gone", async () => {
    vi.mocked(getConnectedAgents)
        .mockResolvedValueOnce({ success: listOf(claude) })
        .mockResolvedValueOnce({ success: listOf() });
    vi.mocked(disconnectAgent).mockResolvedValue({ error: { errorKey: "MCP_AGENT_NOT_FOUND" } });
    draw();

    fireEvent.click(await screen.findByTestId("agent-disconnect"));
    fireEvent.click(screen.getByTestId("agent-disconnect-confirm"));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("MCP_AGENT_NOT_FOUND"));
    await waitFor(() => expect(screen.queryByTestId("agent-row")).toBeNull());
});

it("offers another try when the list did not load", async () => {
    vi.mocked(getConnectedAgents).mockResolvedValueOnce({ error: {} }).mockResolvedValueOnce({ success: listOf() });
    draw();
    await screen.findByTestId("agents-failed");
    fireEvent.click(screen.getByText("TryAgain"));
    expect(await screen.findByTestId("agents-address")).toBeInTheDocument();
});
