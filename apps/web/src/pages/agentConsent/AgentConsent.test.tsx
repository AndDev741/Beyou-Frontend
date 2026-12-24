/**
 * The page an outside agent sends a person to. What matters: the app's request reaches the server
 * untouched, both permissions are the person's own choice, and a request that arrives before
 * anybody signed in is still there afterwards.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import { decideAgentConsent, getAgentConsent } from "@beyou/api/connections/agentsApi";
import type { AgentConsent as Asking } from "@beyou/types/connections/connections";
import {
    AGENT_CONSENT_ROUTE,
    forgetAgentConsent,
    pendingAgentConsent,
    rememberAgentConsent,
} from "../../components/connections/pendingAgentConsent";
import { renderWithProviders } from "../../test/test-utils";
import { leaveTo } from "../../utils/leaveTo";
import AgentConsent from "./AgentConsent";

vi.mock("@beyou/api/connections/agentsApi", () => ({ getAgentConsent: vi.fn(), decideAgentConsent: vi.fn() }));
vi.mock("../../utils/leaveTo", () => ({ leaveTo: vi.fn() }));

const SEARCH = "?client_id=beyou_x&redirect_uri=https%3A%2F%2Fclaude.ai%2Fcb&state=a%26b";
const BACK = "https://claude.ai/cb?code=byc_1";

const asks = (over: Partial<Asking> = {}): Asking => ({
    app: "Claude",
    returnsTo: "claude.ai",
    local: false,
    outsideApps: [],
    ...over,
});

const Home = () => <p data-testid="home">{useLocation().pathname}</p>;
const draw = (authState: "authenticated" | "unauthenticated" = "authenticated") =>
    renderWithProviders(
        <Routes>
            <Route path={AGENT_CONSENT_ROUTE} element={<AgentConsent authState={authState} />} />
            <Route path="*" element={<Home />} />
        </Routes>,
        { route: `${AGENT_CONSENT_ROUTE}${SEARCH}` },
    );

beforeEach(() => {
    vi.clearAllMocks();
    forgetAgentConsent();
    vi.mocked(decideAgentConsent).mockResolvedValue({ success: { redirect: BACK } });
});

it("passes the app's request on as it came and sends the browser back with the answer", async () => {
    vi.mocked(getAgentConsent).mockResolvedValue({ success: asks() });
    draw();

    fireEvent.click(await screen.findByTestId("agent-consent-allow"));

    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(BACK));
    expect(getAgentConsent).toHaveBeenCalledWith(SEARCH, expect.any(Function));
    expect(decideAgentConsent).toHaveBeenCalledWith(
        SEARCH,
        { approve: true, write: true, outsideApps: false },
        expect.any(Function),
    );
    expect(screen.queryByTestId("agent-consent-outside")).toBeNull();
});

it("asks about the connected apps on their own, unticked", async () => {
    vi.mocked(getAgentConsent).mockResolvedValue({ success: asks({ outsideApps: ["Gmail", "Notion"] }) });
    draw();

    expect(await screen.findByTestId("agent-consent-outside")).not.toBeChecked();
    fireEvent.click(screen.getByTestId("agent-consent-outside"));
    fireEvent.click(screen.getByTestId("agent-consent-read"));
    fireEvent.click(screen.getByTestId("agent-consent-allow"));

    await waitFor(() =>
        expect(decideAgentConsent).toHaveBeenCalledWith(
            SEARCH,
            { approve: true, write: false, outsideApps: true },
            expect.any(Function),
        ),
    );
});

it("a no carries no permission with it", async () => {
    vi.mocked(getAgentConsent).mockResolvedValue({ success: asks() });
    draw();
    fireEvent.click(await screen.findByTestId("agent-consent-deny"));
    await waitFor(() =>
        expect(decideAgentConsent).toHaveBeenCalledWith(
            SEARCH,
            { approve: false, write: false, outsideApps: false },
            expect.any(Function),
        ),
    );
});

it("says why a refused request cannot go ahead, and goes nowhere", async () => {
    vi.mocked(getAgentConsent).mockResolvedValue({ error: { message: "invalid_redirect_uri" } });
    draw();
    expect(await screen.findByRole("alert")).toHaveTextContent("AgentConsentRefused_invalid_redirect_uri");
    expect(screen.queryByTestId("agent-consent-allow")).toBeNull();
    expect(leaveTo).not.toHaveBeenCalled();
});

it("keeps the request for after the sign-in, and spends it once signed in", async () => {
    const page = draw("unauthenticated");
    expect(screen.getByTestId("home")).toHaveTextContent("/");
    expect(getAgentConsent).not.toHaveBeenCalled();
    expect(pendingAgentConsent()).toBe(SEARCH);
    page.unmount();

    vi.mocked(getAgentConsent).mockResolvedValue({ success: asks() });
    draw();
    await screen.findByTestId("agent-consent-allow");
    expect(pendingAgentConsent()).toBeNull();
});

it("forgets a request nobody came back to", () => {
    vi.useFakeTimers();
    rememberAgentConsent(SEARCH);
    vi.advanceTimersByTime(11 * 60 * 1000);
    expect(pendingAgentConsent()).toBeNull();
    vi.useRealTimers();
});
