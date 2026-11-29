import { describe, expect, it } from "vitest";
import { bookHref, excerptParts, excerptText, readBookParams } from "../bookLinks";

describe("book links", () => {
    it("builds the deep link a citation or a quote block opens", () => {
        expect(bookHref("p1", "s 1", 214)).toBe("/notebook/p1/study?view=book&book=s%201&p=214");
        expect(bookHref("p1", "s1", 0)).toBe("/notebook/p1/study?view=book&book=s1&p=1");
    });

    it("reads the view, the book and a valid page from the URL", () => {
        expect(readBookParams(new URLSearchParams("view=book&book=s1&p=12"))).toEqual({ view: "book", book: "s1", page: 12 });
        expect(readBookParams(new URLSearchParams("p=abc")).page).toBeNull();
        expect(readBookParams(new URLSearchParams("p=0")).page).toBeNull();
    });
});

describe("search excerpts", () => {
    it("splits the server's <b> marks into matched runs without rendering HTML", () => {
        expect(excerptParts("the <b>page</b> cache <b>hit</b>")).toEqual([
            { text: "the ", match: false },
            { text: "page", match: true },
            { text: " cache ", match: false },
            { text: "hit", match: true },
        ]);
        expect(excerptText("a <b>b</b> <i>c</i>")).toBe("a b <i>c</i>");
    });
});
