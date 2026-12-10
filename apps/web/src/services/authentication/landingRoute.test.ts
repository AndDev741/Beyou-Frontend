/**
 * Where signing in lands.
 *
 * The assistant is the first screen, with one exception that matters more than the rule: an
 * account that has not finished the tutorial stays on the dashboard. The tutorial's spotlight
 * measures elements of the dashboard, and the assistant page sends such an account away again,
 * so landing it on /assistant would open the app on a redirect.
 *
 * Held here for the function and for two of the three ways in (password, Google). The third,
 * a federated provider, is held next to its own mocks in `useOidcLogin.test.ts`.
 */
import { renderHook, waitFor } from "@testing-library/react";
import type { TFunction } from "i18next";
import type { NavigateFunction } from "react-router-dom";
import { ASSISTANT_LANDING, TUTORIAL_LANDING, landingRoute } from "./landingRoute";
import loginRequest from "./request/loginRequest";
import googleRequest from "./request/googleRequest";
import { hydratePerfil } from "../user/hydratePerfil";
import handleLogin from "./useLogin";
import useGoogleLogin from "./useGoogleLogin";

vi.mock("./request/loginRequest", () => ({ default: vi.fn() }));
vi.mock("./request/googleRequest", () => ({ default: vi.fn() }));
vi.mock("../user/hydratePerfil", () => ({ hydratePerfil: vi.fn() }));

const t = ((key: string) => key) as unknown as TFunction;
const account = (isTutorialCompleted: boolean | undefined) => ({
    id: "u1",
    name: "Ana",
    email: "ana@example.com",
    isTutorialCompleted,
});

/** `vi.fn()` alone is not a NavigateFunction to tsc, and vitest does not typecheck. */
const navigator = () => {
    const spy = vi.fn();
    return { spy, navigate: spy as unknown as NavigateFunction };
};

beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    window.history.replaceState(null, "", "/");
});

describe("landingRoute", () => {
    it("is the assistant for an account that finished the tutorial", () => {
        expect(landingRoute(account(true))).toBe("/assistant");
        expect(ASSISTANT_LANDING).toBe("/assistant");
    });

    it("is the dashboard while the tutorial is not finished, or when nothing says it is", () => {
        expect(landingRoute(account(false))).toBe("/dashboard");
        expect(landingRoute(account(undefined))).toBe("/dashboard");
        expect(landingRoute({ isTutorialCompleted: null })).toBe("/dashboard");
        expect(landingRoute(null)).toBe("/dashboard");
        expect(landingRoute(undefined)).toBe("/dashboard");
        expect(TUTORIAL_LANDING).toBe("/dashboard");
    });
});

describe("signing in with a password", () => {
    it("lands on the assistant once the tutorial is done", async () => {
        vi.mocked(loginRequest).mockResolvedValue({ success: account(true) as never });
        const { spy, navigate } = navigator();
        const dispatch = vi.fn();

        const error = await handleLogin("ana@example.com", "secret", t, dispatch, navigate);

        expect(error).toBeNull();
        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith("/assistant");
        // The profile is in the store before the route changes: the page reads the same flag.
        expect(vi.mocked(hydratePerfil).mock.invocationCallOrder[0]).toBeLessThan(spy.mock.invocationCallOrder[0]);
    });

    it("stays on the dashboard while the tutorial is not completed", async () => {
        vi.mocked(loginRequest).mockResolvedValue({ success: account(false) as never });
        const { spy, navigate } = navigator();

        await handleLogin("new@example.com", "secret", t, vi.fn(), navigate);

        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith("/dashboard");
    });

    it("goes nowhere when the sign-in is refused", async () => {
        vi.mocked(loginRequest).mockResolvedValue({ error: " " });
        const { spy, navigate } = navigator();

        const error = await handleLogin("ana@example.com", "wrong", t, vi.fn(), navigate);

        expect(error).toBe("WrongPassOrEmailError");
        expect(spy).not.toHaveBeenCalled();
    });
});

describe("signing in with Google", () => {
    const comeBackFromGoogle = () => {
        sessionStorage.setItem("oauth_state", "state-kept-by-this-tab");
        window.history.replaceState(null, "", "/?code=abc&state=state-kept-by-this-tab");
    };

    it("lands on the assistant once the tutorial is done", async () => {
        comeBackFromGoogle();
        vi.mocked(googleRequest).mockResolvedValue({ success: account(true) as never });
        const { spy, navigate } = navigator();

        renderHook(() => useGoogleLogin(navigate, vi.fn(), t));

        await waitFor(() => expect(spy).toHaveBeenCalledWith("/assistant"));
        expect(spy).toHaveBeenCalledTimes(1);
        expect(googleRequest).toHaveBeenCalledWith("abc");
    });

    it("stays on the dashboard while the tutorial is not completed", async () => {
        comeBackFromGoogle();
        vi.mocked(googleRequest).mockResolvedValue({ success: account(false) as never });
        const { spy, navigate } = navigator();

        renderHook(() => useGoogleLogin(navigate, vi.fn(), t));

        await waitFor(() => expect(spy).toHaveBeenCalledWith("/dashboard"));
        expect(spy).toHaveBeenCalledTimes(1);
    });
});
