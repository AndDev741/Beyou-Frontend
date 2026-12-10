/**
 * The assistant's bubble and its side panel, around the /assistant page.
 *
 * On /assistant the page is the conversation. A bubble there would open a second copy of the
 * chat over the first, so the bubble is not drawn and nothing can open the panel. Everywhere
 * else it is as it was.
 */
import { Link } from "react-router-dom";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { tutorialCompletedEnter } from "@beyou/state/user/perfilSlice";
import store from "../../redux/store";
import { renderWithProviders } from "../../test/test-utils";
import { openAgentPanel } from "./agentPanelBus";
import AgentWidget from "./AgentWidget";

// The panel is the whole chat. A stub that says whether it is mounted and open is all this needs.
vi.mock("./AgentPanel", () => ({
    default: ({ open }: { open: boolean }) => <div data-testid="agent-panel" data-open={open} />,
}));

const openAt = (route: string) =>
    renderWithProviders(
        <>
            <AgentWidget />
            <Link to="/assistant">to-assistant</Link>
            <Link to="/habits">to-habits</Link>
        </>,
        { route },
    );

beforeEach(() => {
    store.dispatch(tutorialCompletedEnter(true));
});

afterAll(() => {
    store.dispatch(tutorialCompletedEnter(false));
});

describe("AgentWidget", () => {
    it("opens the panel from the bubble on an ordinary page", async () => {
        openAt("/dashboard");

        fireEvent.click(screen.getByRole("button", { name: "OpenAssistant" }));

        expect(await screen.findByTestId("agent-panel")).toHaveAttribute("data-open", "true");
        // The chat owns that corner while it is open.
        expect(screen.queryByRole("button", { name: "OpenAssistant" })).not.toBeInTheDocument();
    });

    it("draws no bubble on /assistant, and nothing opens the panel there", async () => {
        openAt("/assistant");
        expect(screen.queryByRole("button", { name: "OpenAssistant" })).not.toBeInTheDocument();

        // A page handing the assistant a draft asks for the panel through this event.
        act(() => openAgentPanel());

        expect(screen.queryByTestId("agent-panel")).not.toBeInTheDocument();
    });

    /**
     * Arriving closes the panel without unmounting it, so a reply it was receiving is not cut
     * off. Leaving unmounts it: its copy of the conversation is older than the page's now, and
     * its next open has to read the list again.
     */
    it("closes the panel on the way in to /assistant and starts it fresh on the way out", async () => {
        openAt("/dashboard");
        fireEvent.click(screen.getByRole("button", { name: "OpenAssistant" }));
        await screen.findByTestId("agent-panel");

        fireEvent.click(screen.getByRole("link", { name: "to-assistant" }));

        await waitFor(() => expect(screen.getByTestId("agent-panel")).toHaveAttribute("data-open", "false"));
        expect(screen.queryByRole("button", { name: "OpenAssistant" })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole("link", { name: "to-habits" }));

        await waitFor(() => expect(screen.queryByTestId("agent-panel")).not.toBeInTheDocument());
        expect(screen.getByRole("button", { name: "OpenAssistant" })).toBeInTheDocument();
    });

    it("stays out of the way everywhere until the tutorial is done", () => {
        store.dispatch(tutorialCompletedEnter(false));
        openAt("/dashboard");

        expect(screen.queryByRole("button", { name: "OpenAssistant" })).not.toBeInTheDocument();
        act(() => openAgentPanel());
        expect(screen.queryByTestId("agent-panel")).not.toBeInTheDocument();
    });
});
