import { isBefreeDenied, readBefreeConnectAnswer } from "./befreeConnectReturn";
import { readGoogleConnectAnswer } from "./googleConnectReturn";

/**
 * `/` receives three returns with the same parameter names: a Google sign-in, a Google
 * connection and a beFree connection. Only `state` tells them apart, so the two readers
 * together are the fence between them, and no address may be claimed by both.
 */
describe("readBefreeConnectAnswer", () => {
    it("is null for a sign-in return and for a Google connection's return", () => {
        expect(readBefreeConnectAnswer("?code=abc&state=3f2b8c1e-7d4a-4b6f-9c0d-1a2b3c4d5e6f")).toBeNull();
        expect(readBefreeConnectAnswer("?code=abc&state=gconn.w.s1")).toBeNull();
        expect(readBefreeConnectAnswer("?code=abc&state=gconn.m.s1")).toBeNull();
    });

    it("is null without a state, and for a state that only contains the prefix further in", () => {
        expect(readBefreeConnectAnswer("")).toBeNull();
        expect(readBefreeConnectAnswer("?code=abc")).toBeNull();
        expect(readBefreeConnectAnswer("?code=abc&state=xbfconn.w.s1")).toBeNull();
        expect(readBefreeConnectAnswer("?code=abc&state=BFCONN.W.s1")).toBeNull();
    });

    it("reads the code and the state of a beFree trip", () => {
        expect(readBefreeConnectAnswer("?code=c0de-_1&state=bfconn.w.s1")).toEqual({
            state: "bfconn.w.s1",
            code: "c0de-_1",
            error: null,
        });
    });

    it("reads a refusal, and never hands on a code that came with an error", () => {
        const denied = readBefreeConnectAnswer("?error=access_denied&state=bfconn.w.s1");
        expect(denied).toEqual({ state: "bfconn.w.s1", code: null, error: "access_denied" });
        expect(isBefreeDenied(denied!)).toBe(true);

        const both = readBefreeConnectAnswer("?code=abc&error=server_error&state=bfconn.w.s1");
        expect(both).toEqual({ state: "bfconn.w.s1", code: null, error: "server_error" });
        expect(isBefreeDenied(both!)).toBe(false);
    });

    it("still claims a return that carries neither a code nor an error, as one that cannot be finished", () => {
        expect(readBefreeConnectAnswer("?state=bfconn.w.s1")).toEqual({
            state: "bfconn.w.s1",
            code: null,
            error: "missing_code",
        });
    });

    it("never claims an address the Google reader claims, and the other way round", () => {
        for (const search of ["?code=a&state=bfconn.w.s1", "?code=a&state=gconn.w.s1", "?code=a&state=gconn.m.s1"]) {
            const claims = [readBefreeConnectAnswer(search), readGoogleConnectAnswer(search)].filter(Boolean);
            expect(claims).toHaveLength(1);
        }
    });
});
