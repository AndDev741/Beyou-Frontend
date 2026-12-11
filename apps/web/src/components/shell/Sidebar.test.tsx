import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAgentHome, getApprovals } from "@beyou/api/connections/connectionsApi";
import { renderWithProviders } from "../../test/test-utils";
import { eventApproval, homeOf, mailApproval } from "../../test/connectionsFixtures";
import { resetConnectionsStore } from "../connections/connectionsStore";
import Sidebar from "./Sidebar";

// The Assistant item carries a count read from the assistant's queue.
vi.mock("@beyou/api/connections/connectionsApi", () => ({
    getApprovals: vi.fn(),
    getAgentHome: vi.fn(),
}));

const mainLinks = () => {
    const nav = within(screen.getByRole("complementary", { name: "Shortcuts" })).getAllByRole("navigation")[0];
    return within(nav).getAllByRole("link");
};

beforeEach(() => {
    vi.clearAllMocks();
    resetConnectionsStore();
    vi.mocked(getApprovals).mockResolvedValue({ success: { pending: [], recent: [] } });
    vi.mocked(getAgentHome).mockResolvedValue({ success: homeOf() });
});

describe("Sidebar", () => {
    it("lists Ideas right after Notebook, pointing at /ideas", () => {
        renderWithProviders(<Sidebar />, { route: "/dashboard" });
        const links = mainLinks();
        const labels = links.map((link) => link.textContent);

        const ideas = labels.indexOf("Ideas");
        expect(ideas).toBe(labels.indexOf("Notebook") + 1);
        expect(links[ideas]).toHaveAttribute("href", "/ideas");
    });

    /** The chat is where signing in lands, so it is the first thing in the list. */
    it("puts the Assistant first, pointing at /assistant", () => {
        renderWithProviders(<Sidebar />, { route: "/dashboard" });
        const first = mainLinks()[0];

        expect(first).toHaveTextContent("NavAssistant");
        expect(first).toHaveAttribute("href", "/assistant");
        expect(first).not.toHaveAttribute("aria-current");
        expect(screen.queryByTestId("assistant-badge")).not.toBeInTheDocument();
    });

    it("marks the Assistant as the current page on /assistant", () => {
        renderWithProviders(<Sidebar />, { route: "/assistant" });

        expect(mainLinks()[0]).toHaveAttribute("aria-current", "page");
    });

    /**
     * The count is the queue's own length, read from the store the tray and the chat cards
     * use. A number kept apart from them would still say 2 after both were answered.
     */
    it("counts what is waiting for the person on the Assistant item", async () => {
        vi.mocked(getApprovals).mockResolvedValue({ success: { pending: [mailApproval(), eventApproval()], recent: [] } });
        vi.mocked(getAgentHome).mockResolvedValue({ success: homeOf(2) });
        renderWithProviders(<Sidebar />, { route: "/dashboard" });

        const badge = await screen.findByTestId("assistant-badge");
        expect(badge).toHaveTextContent("2");
        expect(badge).toHaveAttribute("data-count", "2");
        // The link says there is something waiting, and is still found by "Assistant".
        const link = mainLinks()[0];
        expect(link).toHaveAttribute("aria-label", "NavAssistantWaiting");
        expect(link).toHaveAttribute("href", "/assistant");
    });

    it("shows a bare dot for a note from the assistant that nobody opened", async () => {
        vi.mocked(getAgentHome).mockResolvedValue({ success: homeOf(0, { enabled: true, unread: true }) });
        renderWithProviders(<Sidebar />, { route: "/dashboard" });

        const badge = await screen.findByTestId("assistant-badge");
        expect(badge).toHaveTextContent("");
        expect(badge).toHaveAttribute("data-count", "0");
    });

    it("stays quiet when the queue cannot be read", async () => {
        vi.mocked(getApprovals).mockResolvedValue({ error: { message: "down" } });
        vi.mocked(getAgentHome).mockResolvedValue({ error: { message: "down" } });
        renderWithProviders(<Sidebar />, { route: "/dashboard" });

        await vi.waitFor(() => expect(getApprovals).toHaveBeenCalledTimes(1));
        expect(screen.queryByTestId("assistant-badge")).not.toBeInTheDocument();
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
});
