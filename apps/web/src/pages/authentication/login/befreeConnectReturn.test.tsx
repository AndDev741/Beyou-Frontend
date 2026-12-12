/**
 * `/` after a trip to beFree for Connected apps.
 *
 * beFree returns to the address Google returns to, which is also the sign-in page. A state
 * that starts with `bfconn.` is a beFree connection: it is finished with this session and the
 * browser lands on /assistant, the address that opens the assistant in full screen. The
 * sign-in form is not mounted for it, and a Google return is not touched by it.
 */
import { StrictMode } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { screen } from "@testing-library/react";
import { toast } from "react-toastify";
import { completeBefreeConnection, completeGoogleConnection } from "@beyou/api/connections/connectionsApi";
import { renderWithProviders } from "../../../test/test-utils";
import { befreeAt, connectedWith, notConnected, withBefree } from "../../../test/connectionsFixtures";
import { getConnectionsState, resetConnectionsStore } from "../../../components/connections/connectionsStore";
import axios from "../../../services/axiosConfig";
import useGoogleLogin from "../../../services/authentication/useGoogleLogin";
import Login from "./login";

vi.mock("@beyou/api/connections/connectionsApi", () => ({
    completeGoogleConnection: vi.fn(),
    completeBefreeConnection: vi.fn(),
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

beforeEach(() => {
    vi.clearAllMocks();
    resetConnectionsStore();
    delete axios.defaults.headers.common.Authorization;
});

describe("back from beFree", () => {
    it("finishes the connection with this session and lands on the assistant, saying so once", async () => {
        signIn();
        const connected = withBefree(notConnected(), befreeAt("ACT"));
        vi.mocked(completeBefreeConnection).mockResolvedValue({ success: connected });

        open("/?code=c0de-_1&state=bfconn.w.s1");

        expect(screen.getByTestId("befree-return")).toHaveTextContent("BefreeReturnConnecting");
        expect(await screen.findByTestId("assistant-route")).toHaveTextContent("/assistant?connected=befree");
        expect(completeBefreeConnection).toHaveBeenCalledTimes(1);
        expect(completeBefreeConnection).toHaveBeenCalledWith("c0de-_1", "bfconn.w.s1", expect.any(Function));
        // The answer is the new state of the connections: the page it lands on already has it.
        expect(getConnectionsState().connections).toEqual(connected);
        expect(toast.error).not.toHaveBeenCalled();
        // Neither the sign-in form nor the Google return saw this address.
        expect(useGoogleLogin).not.toHaveBeenCalled();
        expect(completeGoogleConnection).not.toHaveBeenCalled();
    });

    /** A code is good once. StrictMode runs the effect twice in development. */
    it("spends the code once, even when the effect runs twice", async () => {
        signIn();
        vi.mocked(completeBefreeConnection).mockResolvedValue({ success: withBefree(notConnected(), befreeAt("READ")) });

        open("/?code=abc&state=bfconn.w.s1", true);

        expect(await screen.findByTestId("assistant-route")).toHaveTextContent("/assistant?connected=befree");
        expect(completeBefreeConnection).toHaveBeenCalledTimes(1);
    });

    it("lands on the assistant with the reason in beFree's words when the server refuses the answer", async () => {
        signIn();
        vi.mocked(completeBefreeConnection).mockResolvedValue({ error: { errorKey: "CONNECTION_OAUTH_FAILED" } });

        open("/?code=abc&state=bfconn.w.s1");

        const route = await screen.findByTestId("assistant-route");
        expect(route).toHaveTextContent("/assistant");
        expect(route).not.toHaveTextContent("connected");
        expect(toast.error).toHaveBeenCalledWith("BefreeReturnFailed BEFREE_CONNECTION_OAUTH_FAILED");
        expect(getConnectionsState().connections).toBeNull();
    });

    /** Pressing Cancel at beFree is a choice. A calm line, no error, and nothing sent. */
    it("says calmly that nothing was connected when the person said no at beFree", async () => {
        signIn();

        open("/?error=access_denied&state=bfconn.w.s1");

        const route = await screen.findByTestId("assistant-route");
        expect(route).not.toHaveTextContent("connected");
        expect(toast.info).toHaveBeenCalledWith("BefreeReturnDenied");
        expect(toast.error).not.toHaveBeenCalled();
        expect(completeBefreeConnection).not.toHaveBeenCalled();
    });

    it("treats any other error from beFree as a failure", async () => {
        signIn();

        open("/?error=server_error&state=bfconn.w.s1");

        expect(await screen.findByTestId("assistant-route")).toHaveTextContent("/assistant");
        expect(toast.error).toHaveBeenCalledWith("BefreeReturnFailed");
        expect(completeBefreeConnection).not.toHaveBeenCalled();
    });

    /** No session, nobody to connect beFree to. The code is not sent and the form shows. */
    it("shows the sign-in form and sends nothing when the session is gone", async () => {
        open("/?code=abc&state=bfconn.w.s1");

        expect(await screen.findByRole("button", { name: /Enter/i })).toBeInTheDocument();
        expect(toast.error).toHaveBeenCalledWith("BefreeReturnSignedOut");
        expect(completeBefreeConnection).not.toHaveBeenCalled();
        expect(screen.queryByTestId("assistant-route")).not.toBeInTheDocument();
        expect(screen.queryByTestId("befree-return")).not.toBeInTheDocument();
    });
});

describe("the other returns to `/`, as they were", () => {
    it("leaves a Google connection's return to the Google page", async () => {
        signIn();
        vi.mocked(completeGoogleConnection).mockResolvedValue({ success: connectedWith("READ", "READ") });

        open("/?code=abc&state=gconn.w.s1");

        expect(await screen.findByTestId("assistant-route")).toHaveTextContent("/assistant?connected=google");
        expect(completeBefreeConnection).not.toHaveBeenCalled();
    });

    it("leaves a Google sign-in return to the sign-in hook", async () => {
        open("/?code=abc&state=3f2b8c1e-7d4a-4b6f-9c0d-1a2b3c4d5e6f");

        expect(await screen.findByRole("button", { name: /Enter/i })).toBeInTheDocument();
        expect(useGoogleLogin).toHaveBeenCalled();
        expect(completeBefreeConnection).not.toHaveBeenCalled();
        expect(completeGoogleConnection).not.toHaveBeenCalled();
    });
});
