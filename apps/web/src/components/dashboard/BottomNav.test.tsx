import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { getAgentHome, getApprovals } from "@beyou/api/connections/connectionsApi";
import type { AgentHome, Approval } from "@beyou/types/connections/connections";
import BottomNav from "./BottomNav";
import { AUTHENTICATED_ROUTES } from "../../test/authenticatedRoutes";
import { resetConnectionsStore } from "../connections/connectionsStore";
import { onAgentPanelOpen } from "../agent/agentPanelBus";

// The disc in the middle carries a count from the assistant's queue.
vi.mock("@beyou/api/connections/connectionsApi", () => ({
    getApprovals: vi.fn(),
    getAgentHome: vi.fn(),
}));

const home = (patch: Partial<AgentHome["proactive"]> = {}, pendingApprovals = 0): AgentHome => ({
    pendingApprovals,
    proactive: { available: true, enabled: false, lastRunAt: null, updatesChatId: null, unread: false, ...patch },
});

beforeEach(() => {
    resetConnectionsStore();
    vi.mocked(getApprovals).mockResolvedValue({ success: { pending: [], recent: [] } });
    vi.mocked(getAgentHome).mockResolvedValue({ success: home() });
});

/**
 * The mobile bar after the redesign: five targets (Today, Routines, [Assistant],
 * Habits, More). The destinations that left the bar are still one tap away inside the
 * "More" sheet — with the same label, which is how the e2e suite finds them.
 */
const renderAt = (pathname: string) =>
    render(
        <MemoryRouter initialEntries={[pathname]}>
            <BottomNav />
        </MemoryRouter>,
    );

const ROUTES = [...AUTHENTICATED_ROUTES];

describe("Bottom nav", () => {
    it.each(ROUTES)("renders on %s", (route) => {
        renderAt(route);
        expect(screen.getByRole("navigation", { name: "Shortcuts" })).toBeInTheDocument();
    });

    /**
     * The disc in the middle is a button that opens the assistant over the page that is
     * showing. On a phone it is the only way in, so a disc that stopped asking for the panel
     * would leave the assistant unreachable there. It is not a link: the assistant has no page.
     */
    it("carries the three links, the assistant and the More trigger", () => {
        renderAt("/dashboard");
        const nav = screen.getByRole("navigation", { name: "Shortcuts" });
        expect(within(nav).getAllByRole("link")).toHaveLength(3);
        expect(within(nav).queryByRole("link", { name: /Assistant/ })).not.toBeInTheDocument();
        expect(within(nav).getByText("More")).toBeInTheDocument();

        const asked = vi.fn();
        const stop = onAgentPanelOpen(asked);
        fireEvent.click(within(nav).getByRole("button", { name: "OpenAssistant" }));
        stop();
        expect(asked).toHaveBeenCalledTimes(1);
    });

    it("counts what is waiting for the person on the assistant's disc", async () => {
        const waiting = [{ id: "a-1" }, { id: "a-2" }] as unknown as Approval[];
        vi.mocked(getApprovals).mockResolvedValue({ success: { pending: waiting, recent: [] } });
        vi.mocked(getAgentHome).mockResolvedValue({ success: home({}, 2) });
        renderAt("/dashboard");

        const badge = await screen.findByTestId("assistant-badge-mobile");
        expect(badge).toHaveTextContent("2");
        // The count is for the eye; the name says it for a screen reader.
        expect(screen.getByRole("button", { name: "NavAssistantWaiting" })).toContainElement(badge);
    });

    it("shows a bare dot for a note nobody opened, and nothing when all is quiet", async () => {
        vi.mocked(getAgentHome).mockResolvedValue({ success: home({ unread: true }) });
        const first = renderAt("/dashboard");
        const badge = await screen.findByTestId("assistant-badge-mobile");
        expect(badge).toHaveTextContent("");
        expect(badge).toHaveAttribute("data-count", "0");
        first.unmount();

        resetConnectionsStore();
        vi.mocked(getAgentHome).mockResolvedValue({ success: home() });
        renderAt("/dashboard");
        expect(await screen.findByRole("button", { name: "OpenAssistant" })).toBeInTheDocument();
        expect(screen.queryByTestId("assistant-badge-mobile")).not.toBeInTheDocument();
    });

    it("reaches the remaining destinations through the More sheet", () => {
        renderAt("/dashboard");
        fireEvent.click(screen.getByText("More"));
        const sheet = screen.getByRole("dialog", { name: "More" });
        for (const label of ["Tasks", "Goals", "Calendar", "Categories", "Ideas", "Mood", "Config", "FeedbackShortcutLabel"]) {
            expect(within(sheet).getByRole("link", { name: label })).toBeInTheDocument();
        }
    });

    it("puts Ideas right after Notebook in the sheet, as in the sidebar", () => {
        renderAt("/dashboard");
        fireEvent.click(screen.getByText("More"));
        const labels = within(screen.getByRole("dialog", { name: "More" }))
            .getAllByRole("link")
            .map((link) => link.textContent);
        expect(labels[labels.indexOf("Notebook") + 1]).toBe("Ideas");
        expect(within(screen.getByRole("dialog", { name: "More" })).getByRole("link", { name: "Ideas" })).toHaveAttribute("href", "/ideas");
    });

    /**
     * Derived from the gate's own route list rather than a list written here, because the failure
     * this catches is forgetting one: /mood shipped reachable from the desktop sidebar and from
     * the native app's bar, and unreachable on the web at phone width — the page existed, the
     * shortcut did not, and nothing failed. A page added behind the gate with no way to tap to it
     * now fails instead of being discovered.
     */
    it("reaches every gated page from the bar or the More sheet", () => {
        renderAt("/dashboard");
        const reachable = new Set<string>();
        const collect = (scope: HTMLElement) => {
            for (const link of within(scope).getAllByRole("link")) {
                const href = link.getAttribute("href");
                if (href) reachable.add(href);
            }
        };

        collect(screen.getByRole("navigation", { name: "Shortcuts" }));
        fireEvent.click(screen.getByText("More"));
        collect(screen.getByRole("dialog", { name: "More" }));

        expect([...reachable].sort()).toEqual([...AUTHENTICATED_ROUTES].sort());
    });

    it("closes the sheet after picking a destination", () => {
        renderAt("/dashboard");
        fireEvent.click(screen.getByText("More"));
        fireEvent.click(
            within(screen.getByRole("dialog", { name: "More" })).getByRole("link", { name: "Tasks" }),
        );
        expect(screen.queryByRole("dialog", { name: "More" })).not.toBeInTheDocument();
    });
});

describe("Bottom nav active item", () => {
    // The active item marks WHERE YOU ARE — at most one at a time, and none when
    // the route does not live in the bar (which now has only three links).
    it.each([
        ["/habits", "Habits"],
        ["/routines", "Routines"],
        ["/dashboard", "Dashboard"],
        ["/tasks", null],
        ["/goals", null],
    ])("on %s highlights %s", (route, expected) => {
        renderAt(route);
        const nav = screen.getByRole("navigation", { name: "Shortcuts" });
        const active = within(nav)
            .getAllByRole("link")
            .filter((link) => link.getAttribute("aria-current") === "page");
        if (expected === null) {
            expect(active).toHaveLength(0);
        } else {
            expect(active).toHaveLength(1);
            expect(`${active[0].textContent}${active[0].getAttribute("aria-label") ?? ""}`).toContain(expected);
        }
    });
});
