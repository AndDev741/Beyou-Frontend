import { readBefreeConnectAnswer } from "./befreeConnectReturn";
import { readGoogleConnectAnswer } from "./googleConnectReturn";
import { isNotionDenied, readNotionConnectAnswer } from "./notionConnectReturn";

/**
 * `/` receives four returns with the same parameter names: a Google sign-in, a Google
 * connection, a beFree connection and a Notion connection. Only `state` tells them apart, so
 * the three readers together are the fence between them, and no address may be claimed twice.
 */
describe("readNotionConnectAnswer", () => {
    it("is null for a sign-in return and for the returns of Google and beFree", () => {
        expect(readNotionConnectAnswer("?code=abc&state=3f2b8c1e-7d4a-4b6f-9c0d-1a2b3c4d5e6f")).toBeNull();
        expect(readNotionConnectAnswer("?code=abc&state=gconn.w.s1")).toBeNull();
        expect(readNotionConnectAnswer("?code=abc&state=gconn.m.s1")).toBeNull();
        expect(readNotionConnectAnswer("?code=abc&state=bfconn.w.s1")).toBeNull();
    });

    it("is null without a state, and for a state that only contains the prefix further in", () => {
        expect(readNotionConnectAnswer("")).toBeNull();
        expect(readNotionConnectAnswer("?code=abc")).toBeNull();
        expect(readNotionConnectAnswer("?code=abc&state=xntconn.w.s1")).toBeNull();
        expect(readNotionConnectAnswer("?code=abc&state=NTCONN.W.s1")).toBeNull();
    });

    it("reads the code, the state and the issuer of a Notion trip", () => {
        expect(
            readNotionConnectAnswer("?code=c0de-_1&state=ntconn.w.s1&iss=https%3A%2F%2Fmcp.notion.com"),
        ).toEqual({
            state: "ntconn.w.s1",
            code: "c0de-_1",
            error: null,
            iss: "https://mcp.notion.com",
        });
    });

    it("reads a return that names no issuer, leaving that for the server to judge", () => {
        expect(readNotionConnectAnswer("?code=abc&state=ntconn.w.s1")).toEqual({
            state: "ntconn.w.s1",
            code: "abc",
            error: null,
            iss: null,
        });
    });

    it("reads a refusal, and never hands on a code that came with an error", () => {
        const denied = readNotionConnectAnswer("?error=access_denied&state=ntconn.w.s1");
        expect(denied).toEqual({ state: "ntconn.w.s1", code: null, error: "access_denied", iss: null });
        expect(isNotionDenied(denied!)).toBe(true);

        const both = readNotionConnectAnswer("?code=abc&error=server_error&state=ntconn.w.s1");
        expect(both).toEqual({ state: "ntconn.w.s1", code: null, error: "server_error", iss: null });
        expect(isNotionDenied(both!)).toBe(false);
    });

    it("still claims a return that carries neither a code nor an error, as one that cannot be finished", () => {
        expect(readNotionConnectAnswer("?state=ntconn.w.s1")).toEqual({
            state: "ntconn.w.s1",
            code: null,
            error: "missing_code",
            iss: null,
        });
    });

    it("never claims an address another reader claims, and the other way round", () => {
        const returns = [
            "?code=a&state=ntconn.w.s1",
            "?code=a&state=bfconn.w.s1",
            "?code=a&state=gconn.w.s1",
            "?code=a&state=gconn.m.s1",
        ];
        for (const search of returns) {
            const claims = [
                readNotionConnectAnswer(search),
                readBefreeConnectAnswer(search),
                readGoogleConnectAnswer(search),
            ].filter(Boolean);
            expect(claims).toHaveLength(1);
        }
    });
});
