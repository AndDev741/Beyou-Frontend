import { googleConnectDeepLink, isDenied, readGoogleConnectAnswer } from "./googleConnectReturn";

/**
 * `/` receives two different returns from Google with the same parameter names. Only `state`
 * tells them apart, so this reader is the whole fence between "finish a connection" and
 * "sign someone in".
 */
describe("readGoogleConnectAnswer", () => {
    it("is null for a sign-in return, whose state is a bare UUID", () => {
        expect(readGoogleConnectAnswer("?code=abc&state=3f2b8c1e-7d4a-4b6f-9c0d-1a2b3c4d5e6f")).toBeNull();
    });

    it("is null without a state, and for a state that only contains the prefix further in", () => {
        expect(readGoogleConnectAnswer("")).toBeNull();
        expect(readGoogleConnectAnswer("?code=abc")).toBeNull();
        expect(readGoogleConnectAnswer("?code=abc&state=xgconn.w.s1")).toBeNull();
        expect(readGoogleConnectAnswer("?code=abc&state=GCONN.W.s1")).toBeNull();
    });

    it("reads a browser's trip and a phone's trip off the prefix", () => {
        expect(readGoogleConnectAnswer("?code=4%2F0Abc&state=gconn.w.s1&scope=email")).toEqual({
            client: "WEB",
            state: "gconn.w.s1",
            code: "4/0Abc",
            error: null,
        });
        expect(readGoogleConnectAnswer("?state=gconn.m.s2&code=xyz")).toEqual({
            client: "MOBILE",
            state: "gconn.m.s2",
            code: "xyz",
            error: null,
        });
    });

    it("reads a refusal, and never hands on a code that came with an error", () => {
        const denied = readGoogleConnectAnswer("?error=access_denied&state=gconn.w.s1");
        expect(denied).toEqual({ client: "WEB", state: "gconn.w.s1", code: null, error: "access_denied" });
        expect(isDenied(denied!)).toBe(true);

        const both = readGoogleConnectAnswer("?code=abc&error=server_error&state=gconn.w.s1");
        expect(both?.code).toBeNull();
        expect(isDenied(both!)).toBe(false);
    });

    it("treats a return with neither a code nor an error as one that cannot be finished", () => {
        expect(readGoogleConnectAnswer("?state=gconn.m.s1")).toEqual({
            client: "MOBILE",
            state: "gconn.m.s1",
            code: null,
            error: "missing_code",
        });
    });
});

describe("googleConnectDeepLink", () => {
    it("hands the code and the state to the app", () => {
        const answer = readGoogleConnectAnswer("?code=4%2F0Abc&state=gconn.m.s1")!;
        expect(googleConnectDeepLink(answer)).toBe("beyou://google-connected?code=4%2F0Abc&state=gconn.m.s1");
    });

    it("hands a refusal over the same way, so the app can say nothing was connected", () => {
        const answer = readGoogleConnectAnswer("?error=access_denied&state=gconn.m.s1")!;
        expect(googleConnectDeepLink(answer)).toBe("beyou://google-connected?error=access_denied&state=gconn.m.s1");
    });

    /**
     * Every character that means something in a query has to arrive as itself. A `+` written
     * for a space, or an `&` let through, and the app would exchange a different code.
     */
    it("percent-encodes both values so they come back exactly", () => {
        const code = "4/0A b+c&d=e#f";
        const state = "gconn.m.a/b c&x=1";
        const link = googleConnectDeepLink({ client: "MOBILE", state, code, error: null });

        expect(link).toBe(
            "beyou://google-connected?code=4%2F0A%20b%2Bc%26d%3De%23f&state=gconn.m.a%2Fb%20c%26x%3D1",
        );
        const query = new URLSearchParams(link.slice(link.indexOf("?")));
        expect(query.get("code")).toBe(code);
        expect(query.get("state")).toBe(state);
    });
});
