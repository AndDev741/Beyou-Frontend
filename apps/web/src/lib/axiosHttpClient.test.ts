import { beforeEach, describe, expect, it, vi } from "vitest";
import { AxiosError } from "axios";
import { ApiError } from "@beyou/api";

const instance = vi.hoisted(() => ({
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
}));

// The suite's setup replaces axios with a stub whose `isAxiosError` always says no. This file
// is about what the adapter does with a real axios failure, so it gets the real library, and
// only the app's configured instance is replaced.
vi.unmock("axios");
vi.mock("../services/axiosConfig", () => ({ default: instance }));

import { axiosHttpClient } from "./axiosHttpClient";

beforeEach(() => {
    vi.clearAllMocks();
});

/**
 * The shared API layer names a time limit on the calls that wait on a model (the Second Brain
 * overview takes up to ninety seconds on the server). The phone's client needs it or it gives
 * up at twenty. On the web the same number reaches axios, which had no limit before and so
 * waited for as long as the proxy let it.
 */
describe("axiosHttpClient and a call's time limit", () => {
    it("hands the limit to axios as it came, on a POST with no body too", async () => {
        instance.post.mockResolvedValue({ data: { text: "A read." }, headers: {} });

        const response = await axiosHttpClient.post("/second-brain/insight/refresh", undefined, { timeout: 100_000 });

        expect(instance.post).toHaveBeenCalledWith("/second-brain/insight/refresh", undefined, { timeout: 100_000 });
        expect(response.data).toEqual({ text: "A read." });
    });

    it("leaves a call that names no limit without one", async () => {
        instance.get.mockResolvedValue({ data: {}, headers: {} });

        await axiosHttpClient.get("/second-brain");

        expect(instance.get).toHaveBeenCalledWith("/second-brain", undefined);
    });

    /**
     * What axios throws when the limit runs out: an AxiosError with no response. It has to
     * come out as a status-0 ApiError, the same shape the phone's client gives, because that
     * is what the Second Brain hooks read before they check whether the overview was written
     * anyway.
     */
    it("turns axios running out of time into a status-0 ApiError", async () => {
        instance.post.mockRejectedValue(new AxiosError("timeout of 100000ms exceeded", AxiosError.ECONNABORTED));

        const failure = await axiosHttpClient
            .post("/second-brain/insight/refresh", undefined, { timeout: 100_000 })
            .catch((error: unknown) => error);

        expect(failure).toBeInstanceOf(ApiError);
        expect((failure as ApiError).status).toBe(0);
        expect((failure as ApiError).message).toBe("timeout of 100000ms exceeded");
    });

    /** An empty 204, which is how the server says a week had nothing to review. */
    it("passes an empty answer through for the caller to read", async () => {
        instance.post.mockResolvedValue({ data: "", headers: {} });

        const response = await axiosHttpClient.post("/second-brain/reviews/write", undefined, { timeout: 60_000 });

        expect(response.data).toBe("");
    });
});
