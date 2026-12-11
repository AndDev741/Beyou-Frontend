/**
 * `/` after a trip to Google for Connected apps.
 *
 * Google is allowed to send a browser back to one address, `/`, which is also the sign-in page
 * and the return address of "sign in with Google". So the page has three jobs that must not
 * leak into each other, picked by the `state` Google hands back:
 *
 *   gconn.w.…   a browser connected Google: finish it with this session, go to /assistant
 *               (the address that opens the assistant's panel in full screen)
 *   gconn.m.…   the phone app did: hand the answer to the app and do nothing else here
 *   anything else   the sign-in page, exactly as before
 */
import { StrictMode } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { screen, waitFor } from "@testing-library/react";
import { toast } from "react-toastify";
import { completeGoogleConnection } from "@beyou/api/connections/connectionsApi";
import { renderWithProviders } from "../../../test/test-utils";
import { connectedWith } from "../../../test/connectionsFixtures";
import { getConnectionsState, resetConnectionsStore } from "../../../components/connections/connectionsStore";
import axios from "../../../services/axiosConfig";
import useGoogleLogin from "../../../services/authentication/useGoogleLogin";
import { leaveTo } from "../../../utils/leaveTo";
import Login from "./login";

vi.mock("@beyou/api/connections/connectionsApi", () => ({ completeGoogleConnection: vi.fn() }));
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

describe("back from Google in the browser that started the trip", () => {
    it("finishes the connection with this session and lands on the assistant, saying so once", async () => {
        signIn();
        const connected = connectedWith("READ", "READ");
        vi.mocked(completeGoogleConnection).mockResolvedValue({ success: connected });

        open("/?code=4%2F0Abc&state=gconn.w.s1&scope=email");

        expect(screen.getByTestId("google-return-web")).toHaveTextContent("GoogleReturnConnecting");
        expect(await screen.findByTestId("assistant-route")).toHaveTextContent("/assistant?connected=google");
        expect(completeGoogleConnection).toHaveBeenCalledTimes(1);
        expect(completeGoogleConnection).toHaveBeenCalledWith("4/0Abc", "gconn.w.s1", expect.any(Function));
        // The answer is the new state of the connections: the page it lands on already has it.
        expect(getConnectionsState().connections).toEqual(connected);
        expect(toast.error).not.toHaveBeenCalled();
        // The sign-in form never mounted, so its hook never saw a state it would call a forgery.
        expect(useGoogleLogin).not.toHaveBeenCalled();
        expect(leaveTo).not.toHaveBeenCalled();
    });

    /**
     * A code can be spent once. StrictMode runs the effect twice in development, and a second
     * call would answer CONNECTION_TICKET_INVALID right after the first one worked.
     */
    it("spends the code once, even when the effect runs twice", async () => {
        signIn();
        vi.mocked(completeGoogleConnection).mockResolvedValue({ success: connectedWith("READ", "READ") });

        open("/?code=abc&state=gconn.w.s1", true);

        expect(await screen.findByTestId("assistant-route")).toHaveTextContent("/assistant?connected=google");
        expect(completeGoogleConnection).toHaveBeenCalledTimes(1);
    });

    it("lands on the assistant with the reason when the server refuses the answer", async () => {
        signIn();
        vi.mocked(completeGoogleConnection).mockResolvedValue({ error: { errorKey: "CONNECTION_TICKET_INVALID" } });

        open("/?code=abc&state=gconn.w.s1");

        const route = await screen.findByTestId("assistant-route");
        expect(route).toHaveTextContent("/assistant");
        expect(route).not.toHaveTextContent("connected");
        expect(toast.error).toHaveBeenCalledTimes(1);
        expect(vi.mocked(toast.error).mock.calls[0][0]).toContain("GoogleReturnFailed");
        expect(getConnectionsState().connections).toBeNull();
    });

    /** Pressing Cancel at Google is a choice. A calm line, no error, and nothing sent. */
    it("says calmly that nothing was connected when the person said no at Google", async () => {
        signIn();

        open("/?error=access_denied&state=gconn.w.s1");

        const route = await screen.findByTestId("assistant-route");
        expect(route).toHaveTextContent("/assistant");
        expect(route).not.toHaveTextContent("connected");
        expect(toast.info).toHaveBeenCalledWith("GoogleReturnDenied");
        expect(toast.error).not.toHaveBeenCalled();
        expect(completeGoogleConnection).not.toHaveBeenCalled();
    });

    it("treats any other error from Google as a failure", async () => {
        signIn();

        open("/?error=server_error&state=gconn.w.s1");

        expect(await screen.findByTestId("assistant-route")).toHaveTextContent("/assistant");
        expect(toast.error).toHaveBeenCalledWith("GoogleReturnFailed");
        expect(toast.info).not.toHaveBeenCalled();
        expect(completeGoogleConnection).not.toHaveBeenCalled();
    });

    /**
     * No session, nobody to connect Google to. The code is not sent, the address is cleaned,
     * and the person is told to sign in and connect again.
     */
    it("shows the sign-in form and sends nothing when the session is gone", async () => {
        open("/?code=abc&state=gconn.w.s1");

        expect(await screen.findByRole("button", { name: /Enter/i })).toBeInTheDocument();
        expect(toast.error).toHaveBeenCalledWith("GoogleReturnSignedOut");
        expect(completeGoogleConnection).not.toHaveBeenCalled();
        expect(screen.queryByTestId("assistant-route")).not.toBeInTheDocument();
        expect(screen.queryByTestId("google-return-web")).not.toBeInTheDocument();
    });
});

describe("back from Google in a phone's browser", () => {
    /**
     * The connection belongs to the app's session. This browser may even be signed in as
     * someone else, so it must not finish anything: one link back to the app, tried once.
     */
    it("hands the answer to the app through one link, and finishes nothing here", async () => {
        signIn();

        open("/?code=4%2F0Abc&state=gconn.m.s1&scope=email");

        const link = screen.getByTestId("google-return-app");
        expect(link).toHaveAttribute("href", "beyou://google-connected?code=4%2F0Abc&state=gconn.m.s1");
        expect(link).toHaveTextContent("GoogleReturnToApp");
        expect(screen.getAllByRole("link")).toHaveLength(1);
        expect(screen.queryByRole("button")).not.toBeInTheDocument();
        expect(screen.getByText("GoogleReturnPhoneBody")).toBeInTheDocument();

        await waitFor(() => expect(leaveTo).toHaveBeenCalledTimes(1));
        expect(leaveTo).toHaveBeenCalledWith("beyou://google-connected?code=4%2F0Abc&state=gconn.m.s1");
        expect(completeGoogleConnection).not.toHaveBeenCalled();
        expect(useGoogleLogin).not.toHaveBeenCalled();
        expect(screen.queryByTestId("assistant-route")).not.toBeInTheDocument();
    });

    it("tries the link once, even when the effect runs twice", async () => {
        open("/?code=abc&state=gconn.m.s1", true);

        await waitFor(() => expect(leaveTo).toHaveBeenCalled());
        expect(leaveTo).toHaveBeenCalledTimes(1);
    });

    it("hands a refusal to the app the same way", async () => {
        open("/?error=access_denied&state=gconn.m.s1");

        expect(screen.getByTestId("google-return-app")).toHaveAttribute(
            "href",
            "beyou://google-connected?error=access_denied&state=gconn.m.s1",
        );
        expect(screen.getByText("GoogleReturnPhoneDenied")).toBeInTheDocument();
        await waitFor(() =>
            expect(leaveTo).toHaveBeenCalledWith("beyou://google-connected?error=access_denied&state=gconn.m.s1"),
        );
        expect(completeGoogleConnection).not.toHaveBeenCalled();
    });
});

describe("the sign-in page, as it was", () => {
    /**
     * "Sign in with Google" returns here too, with a bare UUID for a state. It has to reach
     * the sign-in hook untouched, and must never be read as a connection.
     */
    it("leaves a Google sign-in return to the sign-in hook", async () => {
        signIn();

        open("/?code=abc&state=3f2b8c1e-7d4a-4b6f-9c0d-1a2b3c4d5e6f");

        expect(await screen.findByRole("button", { name: /Enter/i })).toBeInTheDocument();
        expect(useGoogleLogin).toHaveBeenCalled();
        expect(completeGoogleConnection).not.toHaveBeenCalled();
        expect(leaveTo).not.toHaveBeenCalled();
        expect(screen.queryByTestId("google-return-web")).not.toBeInTheDocument();
        expect(screen.queryByTestId("google-return-app")).not.toBeInTheDocument();
        expect(screen.queryByTestId("assistant-route")).not.toBeInTheDocument();
    });

    it("is the plain sign-in form with nothing in the address", () => {
        open("/");

        expect(screen.getByRole("button", { name: /Enter/i })).toBeInTheDocument();
        expect(useGoogleLogin).toHaveBeenCalled();
        expect(completeGoogleConnection).not.toHaveBeenCalled();
    });
});
