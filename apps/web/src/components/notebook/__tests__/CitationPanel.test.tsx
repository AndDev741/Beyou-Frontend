import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import type { Citation } from "@beyou/types/notebook/notebook";
import { renderWithProviders } from "../../../test/test-utils";

vi.mock("@beyou/api/notebook", () => ({ getPassage: vi.fn() }));

import CitationPanel from "../CitationPanel";
import { BookOpenerContext } from "../study/book/BookOpenerContext";

const citation: Citation = {
    n: 1, kind: "SOURCE", sourceId: "s1", chunkId: "c1", pageId: null,
    title: "CLRS", pageNumber: 296, excerpt: "The successor has no left child.",
};

describe("CitationPanel", () => {
    /**
     * It sits inline under an answer and blocks nothing, so it is a region. As a `dialog` it made
     * the study room treat it as a modal and ignore Escape, while it had no Escape of its own.
     */
    test("is a labelled region, not a dialog", () => {
        renderWithProviders(<CitationPanel citation={citation} onClose={vi.fn()} />);

        expect(screen.getByRole("region", { name: "NotebookCitationTitle" })).toBeInTheDocument();
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    test("Escape closes it", () => {
        const onClose = vi.fn();
        renderWithProviders(<CitationPanel citation={citation} onClose={onClose} />);

        fireEvent.keyDown(window, { key: "Escape" });

        expect(onClose).toHaveBeenCalledTimes(1);
    });

    /** The study room leaves on Escape unless a layer like this one is open; this is what it looks for. */
    test("marks itself as the layer that owns Escape while it is open", () => {
        renderWithProviders(<CitationPanel citation={citation} onClose={vi.fn()} />);

        expect(document.querySelector("[data-escape-layer]")).toBe(screen.getByTestId("citation-panel"));
    });

    /** In the study room, a citation of a book the server keeps opens the reader at the cited page. */
    test("opens a cited book at its page when the room can read it", () => {
        const open = vi.fn();
        renderWithProviders(
            <BookOpenerContext.Provider value={{ canOpen: (id) => id === "s1", open }}>
                <CitationPanel citation={citation} onClose={vi.fn()} />
            </BookOpenerContext.Provider>
        );

        fireEvent.click(screen.getByTestId("citation-open-book"));

        expect(open).toHaveBeenCalledWith({ sourceId: "s1", page: 296, flashText: "The successor has no left child." });
    });

    test("offers no book outside the room, or for a source without a file", () => {
        const { unmount } = renderWithProviders(<CitationPanel citation={citation} onClose={vi.fn()} />);
        expect(screen.queryByTestId("citation-open-book")).toBeNull();
        unmount();

        renderWithProviders(
            <BookOpenerContext.Provider value={{ canOpen: () => false, open: vi.fn() }}>
                <CitationPanel citation={citation} onClose={vi.fn()} />
            </BookOpenerContext.Provider>
        );
        expect(screen.queryByTestId("citation-open-book")).toBeNull();
    });
});
