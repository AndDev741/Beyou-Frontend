/**
 * `/` after a trip to Notion for Connected apps.
 *
 * Notion returns to the address Google returns to, which is also the sign-in page. A state
 * that starts with `ntconn.` is a Notion connection: it is finished with this session and the
 * browser lands on /assistant, the address that opens the assistant in full screen. The
 * sign-in form is not mounted for it, and the returns of Google and beFree are not touched.
 */
import { StrictMode } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { screen } from "@testing-library/react";
import { toast } from "react-toastify";
import {
    completeBefreeConnection,
    completeGoogleConnection,
    completeNotionConnection,
} from "@beyou/api/connections/connectionsApi";
import { renderWithProviders } from "../../../test/test-utils";
import { befreeAt, connectedWith, notConnected, notionAt, withBefree, withNotion } from "../../../test/connectionsFixtures";
import { getConnectionsState, resetConnectionsStore } from "../../../components/connections/connectionsStore";
import axios from "../../../services/axiosConfig";
import useGoogleLogin from "../../../services/authentication/useGoogleLogin";
import Login from "./login";

vi.mock("@beyou/api/connections/connectionsApi", () => ({
    completeGoogleConnection: vi.fn(),
    completeBefreeConnection: vi.fn(),
    completeNotionConnection: vi.fn(),
}));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../../../utils/leaveTo", () => ({ leaveTo: vi.fn() }));
// The sign-in hooks, mocked so a test can tell whether the sign-in form was mounted at all.
vi.mock("../../../services/authentication/useGoogleLogin", () => ({ default: vi.fn() }));
vi.mock("../../../services/authentication/useLogin", () => ({ default: vi.fn() }));

function Probe() {
    const { pathname, search } = useLocation();
    return <p data-testid="assistant-route">{`${pathname}${search}`}</p>;
}

const open = (route: string, strict = false) => {
    const routes = (
        <Routes>
            <Route path="/" element={<Login />} />
            <Route path="/assistant" element={<Probe />} />
        </Routes>
    );
    return renderWithProviders(strict ? <StrictMode>{routes}</StrictMode> : routes, { route });
};

const signIn = () => {
    axios.defaults.headers.common.Authorization = "Bearer jwt";
};

const ISSUER = "https://mcp.notion.com";

beforeEach(() => {
    vi.clearAllMocks();
    resetConnectionsStore();
    delete axios.defaults.headers.common.Authorization;
});

describe("back from Notion", () => {
    it("finishes the connection with this session, issuer included, and lands on the assistant", async () => {
        signIn();
        const connected = withNotion(notConnected(), notionAt("READ"));
        vi.mocked(completeNotionConnection).mockResolvedValue({ success: connected });

        open(`/?code=c0de-_1&state=ntconn.w.s1&iss=${encodeURIComponent(ISSUER)}`);

        expect(screen.getByTestId("notion-return")).toHaveTextContent("NotionReturnConnecting");
        expect(await screen.findByTestId("assistant-route")).toHaveTextContent("/assistant?connected=notion");
        expect(completeNotionConnection).toHaveBeenCalledTimes(1);
        expect(completeNotionConnection).toHaveBeenCalledWith("c0de-_1", "ntconn.w.s1", ISSUER, expect.any(Function));
        // The answer is the new state of the connections: the page it lands on already has it.
        expect(getConnectionsState().connections).toEqual(connected);
        expect(toast.error).not.toHaveBeenCalled();
        // The sign-in form and the other two returns never saw this address.
        expect(useGoogleLogin).not.toHaveBeenCalled();
        expect(completeGoogleConnection).not.toHaveBeenCalled();
        expect(completeBefreeConnection).not.toHaveBeenCalled();
    });

    it("hands on a return that names no issuer with null in its place", async () => {
        signIn();
        vi.mocked(completeNotionConnection).mockResolvedValue({ success: withNotion(notConnected(), notionAt("READ")) });

        open("/?code=abc&state=ntconn.w.s1");

        await screen.findByTestId("assistant-route");
        expect(completeNotionConnection).toHaveBeenCalledWith("abc", "ntconn.w.s1", null, expect.any(Function));
    });

    /** A code is good once. StrictMode runs the effect twice in development. */
    it("spends the code once, even when the effect runs twice", async () => {
        signIn();
        vi.mocked(completeNotionConnection).mockResolvedValue({ success: withNotion(notConnected(), notionAt("READ")) });

        open("/?code=abc&state=ntconn.w.s1", true);

        expect(await screen.findByTestId("assistant-route")).toHaveTextContent("/assistant?connected=notion");
        expect(completeNotionConnection).toHaveBeenCalledTimes(1);
    });

    it("lands on the assistant with the reason in Notion's words when the server refuses the answer", async () => {
        signIn();
        vi.mocked(completeNotionConnection).mockResolvedValue({ error: { errorKey: "CONNECTION_OAUTH_FAILED" } });

        open("/?code=abc&state=ntconn.w.s1");

        const route = await screen.findByTestId("assistant-route");
        expect(route).toHaveTextContent("/assistant");
        expect(route).not.toHaveTextContent("connected");
        expect(toast.error).toHaveBeenCalledWith("NotionReturnFailed NOTION_CONNECTION_OAUTH_FAILED");
        expect(getConnectionsState().connections).toBeNull();
    });

    /** Pressing Cancel at Notion is a choice. A calm line, no error, and nothing sent. */
    it("says calmly that nothing was connected when the person said no at Notion", async () => {
        signIn();

        open("/?error=access_denied&state=ntconn.w.s1");

        const route = await screen.findByTestId("assistant-route");
        expect(route).not.toHaveTextContent("connected");
        expect(toast.info).toHaveBeenCalledWith("NotionReturnDenied");
        expect(toast.error).not.toHaveBeenCalled();
        expect(completeNotionConnection).not.toHaveBeenCalled();
    });

    it("treats any other error from Notion as a failure", async () => {
        signIn();

        open("/?error=server_error&state=ntconn.w.s1");

        expect(await screen.findByTestId("assistant-route")).toHaveTextContent("/assistant");
        expect(toast.error).toHaveBeenCalledWith("NotionReturnFailed");
        expect(completeNotionConnection).not.toHaveBeenCalled();
    });

    /** No session, nobody to connect Notion to. The code is not sent and the form shows. */
    it("shows the sign-in form and sends nothing when the session is gone", async () => {
        open("/?code=abc&state=ntconn.w.s1");

        expect(await screen.findByRole("button", { name: /Enter/i })).toBeInTheDocument();
        expect(toast.error).toHaveBeenCalledWith("NotionReturnSignedOut");
        expect(completeNotionConnection).not.toHaveBeenCalled();
        expect(screen.queryByTestId("assistant-route")).not.toBeInTheDocument();
        expect(screen.queryByTestId("notion-return")).not.toBeInTheDocument();
    });
});

describe("the other returns to `/`, as they were", () => {
    it("leaves a Google connection's return to the Google page", async () => {
        signIn();
        vi.mocked(completeGoogleConnection).mockResolvedValue({ success: connectedWith("READ", "READ") });

        open("/?code=abc&state=gconn.w.s1");

        expect(await screen.findByTestId("assistant-route")).toHaveTextContent("/assistant?connected=google");
        expect(completeNotionConnection).not.toHaveBeenCalled();
    });

    it("leaves a beFree return to the beFree page", async () => {
        signIn();
        vi.mocked(completeBefreeConnection).mockResolvedValue({ success: withBefree(notConnected(), befreeAt("READ")) });

        open("/?code=abc&state=bfconn.w.s1");

        expect(await screen.findByTestId("assistant-route")).toHaveTextContent("/assistant?connected=befree");
        expect(completeNotionConnection).not.toHaveBeenCalled();
    });

    it("leaves a Google sign-in return to the sign-in hook", async () => {
        open("/?code=abc&state=3f2b8c1e-7d4a-4b6f-9c0d-1a2b3c4d5e6f");

        expect(await screen.findByRole("button", { name: /Enter/i })).toBeInTheDocument();
        expect(useGoogleLogin).toHaveBeenCalled();
        expect(completeNotionConnection).not.toHaveBeenCalled();
        expect(completeGoogleConnection).not.toHaveBeenCalled();
    });
});
