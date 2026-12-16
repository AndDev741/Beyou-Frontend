import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ArchivedTopic, NotebookHome as Home, TopicSummary } from "@beyou/types/notebook/notebook";
import { renderWithProviders } from "../../../test/test-utils";
import { makeStore } from "../../../components/notebook/cycles/__tests__/fixtures";

vi.mock("@beyou/api/notebook", () => ({
    getNotebookHome: vi.fn(),
    listRoadmapDrafts: vi.fn(),
    deleteRoadmapDraft: vi.fn(),
    setTopicArchived: vi.fn(),
}));
// Today's study cycle card reads its own endpoint; the home's own parts are what is under test.
vi.mock("../../../components/notebook/cycles/StudyTodayCard", () => ({ default: () => null }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from "react-toastify";
import { getNotebookHome, listRoadmapDrafts, setTopicArchived } from "@beyou/api/notebook";
import NotebookHome from "../NotebookHome";

const topic = (id: string, title: string): TopicSummary => ({
    id, title, icon: null, description: null, progress: { done: 1, total: 4 }, cardsDue: 0, sourcesCount: 0, next: null,
    goal: null, habit: null, preview: [], previewEdges: [], updatedAt: "2026-12-01T00:00:00Z",
});

const archived = (id: string, title: string, cardsDue = 0): ArchivedTopic => ({
    id, title, icon: null, progress: { done: 2, total: 5 }, cardsDue, archivedAt: "2026-12-15T10:00:00Z",
});

const home = (over: Partial<Home> = {}): Home => ({
    topics: [], continueStudying: null, review: { due: 0, byTopic: [], streak: 0 }, archived: [], ...over,
});

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listRoadmapDrafts).mockResolvedValue({ success: [] });
});

describe("NotebookHome: one topic's review", () => {
    test("with cards from two topics, each topic opens a queue of its own", async () => {
        vi.mocked(getNotebookHome).mockResolvedValue({ success: home({
            topics: [topic("t1", "Direito"), topic("t2", "Informática")],
            review: { due: 7, byTopic: [{ topicId: "t1", title: "Direito", due: 4 }, { topicId: "t2", title: "Informática", due: 3 }], streak: 0 },
        }) });

        renderWithProviders(<NotebookHome />, { storeOverride: makeStore(), route: "/notebook" });

        const links = await screen.findAllByTestId("notebook-review-topic-link");
        expect(links.map((link) => link.getAttribute("href"))).toEqual(["/notebook/review?topic=t1", "/notebook/review?topic=t2"]);
        expect(links[0]).toHaveTextContent("Direito4");
        expect(screen.getByTestId("notebook-review-now")).toHaveAttribute("href", "/notebook/review");
    });

    /** One topic's queue would be the whole queue again, so the home offers no second way in. */
    test("with cards from one topic, the general review is the only button", async () => {
        vi.mocked(getNotebookHome).mockResolvedValue({ success: home({
            topics: [topic("t1", "Direito")],
            review: { due: 4, byTopic: [{ topicId: "t1", title: "Direito", due: 4 }], streak: 0 },
        }) });

        renderWithProviders(<NotebookHome />, { storeOverride: makeStore(), route: "/notebook" });

        expect(await screen.findByTestId("notebook-review-now")).toBeInTheDocument();
        expect(screen.queryByTestId("notebook-review-topics")).not.toBeInTheDocument();
    });
});

describe("NotebookHome: archived topics", () => {
    test("archived topics sit apart, open, and come back with one button", async () => {
        vi.mocked(getNotebookHome)
            .mockResolvedValueOnce({ success: home({ topics: [topic("t1", "Direito")], archived: [archived("t9", "Inglês", 3)] }) })
            .mockResolvedValueOnce({ success: home({ topics: [topic("t1", "Direito"), topic("t9", "Inglês")] }) });
        vi.mocked(setTopicArchived).mockResolvedValue({ success: undefined });

        renderWithProviders(<NotebookHome />, { storeOverride: makeStore(), route: "/notebook" });

        const list = await screen.findByTestId("notebook-archived");
        expect(screen.getAllByTestId("topic-card")).toHaveLength(1);
        const row = within(list).getByTestId("archived-topic");
        expect(within(row).getByRole("link")).toHaveAttribute("href", "/notebook/t9");
        expect(row).toHaveTextContent("NotebookArchivedCardsDue");

        fireEvent.click(within(row).getByTestId("archived-topic-restore"));

        await waitFor(() => expect(setTopicArchived).toHaveBeenCalledWith("t9", false, expect.any(Function)));
        await waitFor(() => expect(screen.getAllByTestId("topic-card")).toHaveLength(2));
        expect(screen.queryByTestId("notebook-archived")).not.toBeInTheDocument();
        expect(toast.success).toHaveBeenCalledWith("NotebookTopicUnarchivedToast");
    });

    /** Every topic put away is not a first visit: the archived list shows, the empty invitation does not. */
    test("a notebook with only archived topics is not shown as empty", async () => {
        vi.mocked(getNotebookHome).mockResolvedValue({ success: home({ archived: [archived("t9", "Inglês")] }) });

        renderWithProviders(<NotebookHome />, { storeOverride: makeStore(), route: "/notebook" });

        expect(await screen.findByTestId("notebook-archived")).toBeInTheDocument();
        expect(screen.queryByText("NotebookEmptyTitle")).not.toBeInTheDocument();
    });

    test("a refused unarchive says why and leaves the list as it was", async () => {
        vi.mocked(getNotebookHome).mockResolvedValue({ success: home({ topics: [topic("t1", "Direito")], archived: [archived("t9", "Inglês")] }) });
        vi.mocked(setTopicArchived).mockResolvedValue({ error: { errorKey: "NOTEBOOK_PAGE_NOT_FOUND" } });

        renderWithProviders(<NotebookHome />, { storeOverride: makeStore(), route: "/notebook" });

        fireEvent.click(await screen.findByTestId("archived-topic-restore"));

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith("NOTEBOOK_PAGE_NOT_FOUND"));
        expect(getNotebookHome).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId("notebook-archived")).toBeInTheDocument();
    });
});
