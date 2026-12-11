import { StrictMode } from "react";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { configureStore } from "@reduxjs/toolkit";
import rootReducer from "@beyou/state/rootReducer";
import {
    answerSecondBrainQuestion,
    createSecondBrainFact,
    deleteSecondBrainFact,
    deleteSecondBrainNote,
    deleteSecondBrainOldNote,
    discardSecondBrainOldNoteLine,
    editSecondBrainFact,
    editSecondBrainNote,
    getSecondBrain,
    getSecondBrainReviews,
    keepSecondBrainOldNoteLine,
    markSecondBrainReviewSeen,
    refillSecondBrainQuestions,
    refreshSecondBrainInsight,
    setSecondBrainReviewIntention,
    setSecondBrainSource,
    skipSecondBrainQuestion,
    turnOffSecondBrainAi,
    writeSecondBrainReview,
} from "@beyou/api/secondBrain/secondBrainApi";
import { updateNotificationPreferences } from "@beyou/api/notification/notificationPreferences";
import { SECOND_BRAIN_REVIEW_WRITE_EVERY_MS, refreshSecondBrain } from "@beyou/state";
import type {
    SecondBrainDriftItem,
    SecondBrainFact,
    SecondBrainMemoryGroup,
    SecondBrainNote,
    SecondBrainOverview,
    SecondBrainPattern,
    SecondBrainQuestion,
    SecondBrainWeeklyReview,
} from "@beyou/types/secondBrain/secondBrain";
import { openAgentPanelWithDraft } from "../../components/agent/agentPanelBus";
import { renderWithProviders } from "../../test/test-utils";
import SecondBrain from "./SecondBrain";

vi.mock("@beyou/api/secondBrain/secondBrainApi", () => ({
    getSecondBrain: vi.fn(),
    setSecondBrainSource: vi.fn(),
    createSecondBrainFact: vi.fn(),
    editSecondBrainFact: vi.fn(),
    deleteSecondBrainFact: vi.fn(),
    refillSecondBrainQuestions: vi.fn(),
    answerSecondBrainQuestion: vi.fn(),
    skipSecondBrainQuestion: vi.fn(),
    refreshSecondBrainInsight: vi.fn(),
    editSecondBrainNote: vi.fn(),
    deleteSecondBrainNote: vi.fn(),
    keepSecondBrainOldNoteLine: vi.fn(),
    discardSecondBrainOldNoteLine: vi.fn(),
    deleteSecondBrainOldNote: vi.fn(),
    writeSecondBrainReview: vi.fn(),
    getSecondBrainReviews: vi.fn(),
    markSecondBrainReviewSeen: vi.fn(),
    setSecondBrainReviewIntention: vi.fn(),
    turnOffSecondBrainAi: vi.fn(),
}));

// The email switch is a notification preference, saved through that module's call.
vi.mock("@beyou/api/notification/notificationPreferences", () => ({
    updateNotificationPreferences: vi.fn(),
}));

// The Connected apps block sits under the sources and reads its own endpoints through its own
// store. It is answered here as "this server has no Google client", its quietest state, so
// nothing this file asserts about the page (its alerts, its seven switches) is about that block.
// Plain functions and not vi.fn: `clearAllMocks` must not be able to empty them.
vi.mock("@beyou/api/connections/connectionsApi", () => ({
    getConnections: async () => ({
        success: {
            available: false,
            google: { connected: false, account: null, needsReconnect: false, sources: [] },
        },
    }),
    getApprovals: async () => ({ success: { pending: [], recent: [] } }),
    getAgentHome: async () => ({
        success: {
            pendingApprovals: 0,
            proactive: { available: false, enabled: false, lastRunAt: null, updatesChatId: null, unread: false },
        },
    }),
}));

vi.mock("../../components/useAuthGuard", () => ({ default: () => {} }));

vi.mock("../../components/agent/agentPanelBus", () => ({
    openAgentPanelWithDraft: vi.fn(),
}));

const question = (id: string, kind: SecondBrainQuestion["kind"], text: string): SecondBrainQuestion => ({
    id,
    kind,
    text,
    status: "OPEN",
    answer: null,
    createdAt: "2026-11-13T09:00:00Z",
    answeredAt: null,
});

const fact = (id: string, kind: SecondBrainFact["kind"], text: string, origin: SecondBrainFact["origin"] = "USER"): SecondBrainFact => ({
    id,
    kind,
    text,
    origin,
    createdAt: "2026-11-13T09:00:00Z",
    updatedAt: "2026-11-13T09:00:00Z",
});

const overview = (patch: Partial<SecondBrainOverview> = {}): SecondBrainOverview => ({
    insight: { text: "You kept most of the week.", verdict: "ON_COURSE", generatedAt: "2026-11-13T08:00:00Z", stale: false },
    goalsAhead: [
        {
            id: "goal-1",
            name: "Visa interview",
            iconId: "lucide:plane",
            currentValue: 3,
            targetValue: 10,
            unit: "sessions",
            endDate: "2026-12-01",
            daysRemaining: 18,
            percentComplete: 30,
            remainingValue: 7,
            requiredPerDay: 0.4,
            expectedPercent: 55,
            pace: "BEHIND",
        },
    ],
    routine: {
        thisWeekPercent: 72,
        previousWeekPercent: 64,
        slipping: [{ name: "Read", asked: 5, checked: 1, skipped: 3 }],
        steady: [{ name: "Gym", asked: 3, checked: 3, skipped: 0 }],
    },
    areas: [
        { categoryId: "c1", name: "Health", iconId: null, asked: 12, checked: 10, percent: 83 },
        { categoryId: "c2", name: "Study", iconId: null, asked: 10, checked: 3, percent: 30 },
    ],
    questions: [question("q1", "PROFILE_OBJECTIVES", "What do you want out of this year?")],
    facts: [fact("f1", "LIKE", "Cooking on Sundays")],
    sources: [
        { source: "ROUTINES", enabled: true },
        { source: "GOALS", enabled: true },
        { source: "MOOD", enabled: true },
        { source: "CALENDAR", enabled: false },
        { source: "NOTEBOOK", enabled: false },
        { source: "IDEAS", enabled: false },
    ],
    aiAvailable: true,
    memory: [],
    oldNote: [],
    ...patch,
});

const note = (
    id: string,
    text: string,
    origin: SecondBrainNote["origin"] = "ANSWER",
    subjectName = "Gym",
): SecondBrainNote => ({
    id,
    text,
    origin,
    subjectName,
    createdAt: "2026-11-21T10:00:00Z",
    updatedAt: "2026-11-21T10:00:00Z",
});

/**
 * A category with its own note, a habit, and the notes of a habit deleted since, which moved
 * to the category and show as their own subject; then the group of routines and the rest.
 */
const memory = (): SecondBrainMemoryGroup[] => [
    {
        categoryId: "c1",
        categoryName: "Health",
        categoryIconId: null,
        subjects: [
            {
                type: "CATEGORY",
                id: "c1",
                name: "Health",
                iconId: null,
                formerType: null,
                notes: [note("n1", "Health is the year's priority", "ASSISTANT", "Health")],
            },
            {
                type: "HABIT",
                id: "h1",
                name: "Gym",
                iconId: null,
                formerType: null,
                notes: [note("n2", "Wants more energy for work"), note("n3", "Rain is what stops it")],
            },
            {
                type: "CATEGORY",
                id: "c1",
                name: "Swimming",
                iconId: null,
                formerType: "HABIT",
                notes: [note("n4", "Stopped when the pool closed", "ANSWER", "Swimming")],
            },
        ],
    },
    {
        categoryId: null,
        categoryName: null,
        categoryIconId: null,
        subjects: [
            {
                type: "ROUTINE",
                id: "r1",
                name: "Morning",
                iconId: null,
                formerType: null,
                notes: [note("n5", "Built around the school run", "USER", "Morning")],
            },
        ],
    },
];

/**
 * StrictMode on purpose. The page fires two requests by itself on a first visit (the question
 * refill and the first overview), and development React runs every effect twice. Rendered
 * plainly, a version that asked the model twice would pass.
 */
const baseState = rootReducer(undefined as never, { type: "@@INIT" } as never);

/** A store of its own per render, so the onboarding flag of one case cannot leak into the next. */
const store = (isTutorialCompleted: boolean) =>
    configureStore({
        reducer: rootReducer,
        preloadedState: { ...baseState, perfil: { ...baseState.perfil, isTutorialCompleted } } as never,
    });

const renderPage = ({ onboarded = true }: { onboarded?: boolean } = {}) =>
    renderWithProviders(
        <StrictMode>
            <SecondBrain />
        </StrictMode>,
        { route: "/second-brain", storeOverride: store(onboarded) },
    );

const mockLoad = (value: SecondBrainOverview) => {
    vi.mocked(getSecondBrain).mockResolvedValue({ success: value });
    vi.mocked(refillSecondBrainQuestions).mockResolvedValue({ success: value.questions });
};

beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    // Fire-and-forget on the page, so every case that shows a review needs it to answer.
    vi.mocked(markSecondBrainReviewSeen).mockResolvedValue({ success: true });
});

describe("SecondBrain", () => {
    it("draws every block from one read", async () => {
        mockLoad(overview());
        renderPage();

        expect(await screen.findByText("You kept most of the week.")).toBeInTheDocument();
        expect(screen.getByText("Visa interview")).toBeInTheDocument();
        // The fixture goal needs 0.4 a day, so the sentence is the weekly one.
        expect(screen.getByText("BriefingGoalPaceBehindWeek")).toBeInTheDocument();
        expect(screen.getByText("72%")).toBeInTheDocument();
        expect(within(screen.getByTestId("second-brain-slipping")).getByText("Read")).toBeInTheDocument();
        expect(within(screen.getByTestId("second-brain-steady")).getByText("Gym")).toBeInTheDocument();
        // A habit skipped again and again says so; one done every time shows no skip count.
        expect(within(screen.getByTestId("second-brain-slipping")).getByTestId("second-brain-item-skipped")).toBeInTheDocument();
        expect(within(screen.getByTestId("second-brain-steady")).queryByTestId("second-brain-item-skipped")).not.toBeInTheDocument();
        expect(screen.getByText("What do you want out of this year?")).toBeInTheDocument();
        expect(screen.getByText("Cooking on Sundays")).toBeInTheDocument();
        // The six sources, and the email switch under them.
        expect(screen.getAllByRole("switch")).toHaveLength(7);
    });

    /**
     * Connected apps is its own block, placed after the sources. The six switches say what
     * Second Brain reads from Beyou; the levels in this block say what the assistant may do
     * outside it, and the note under it tells the two apart.
     */
    it("puts Connected apps after the source switches, as a block of its own", async () => {
        mockLoad(overview());
        renderPage();

        const sources = await screen.findByTestId("second-brain-sources");
        const apps = screen.getByRole("region", { name: "ConnectionsTitle" });
        expect(apps).toHaveAttribute("data-testid", "second-brain-connected-apps");
        expect(sources.compareDocumentPosition(apps) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(within(sources).queryByText("ConnectionsTitle")).not.toBeInTheDocument();
        expect(await within(apps).findByTestId("connections-unavailable")).toHaveTextContent("ConnectionsUnavailable");
    });

    it("names only the two ends of the ranking", async () => {
        mockLoad(overview());
        renderPage();

        const areas = await screen.findAllByTestId("second-brain-area");
        expect(within(areas[0]).getByText("SecondBrainAreaStrongest")).toBeInTheDocument();
        expect(within(areas[1]).getByText("SecondBrainAreaWeakest")).toBeInTheDocument();
    });

    it("asks for more questions once per visit, not once per effect run", async () => {
        mockLoad(overview());
        renderPage();

        await screen.findByText("What do you want out of this year?");
        await waitFor(() => expect(refillSecondBrainQuestions).toHaveBeenCalledTimes(1));
    });

    it("leaves a full question list alone", async () => {
        const five = ["a", "b", "c", "d", "e"].map((id) => question(id, "FOLLOW_UP", `Question ${id}`));
        mockLoad(overview({ questions: five }));
        renderPage();

        await screen.findByText("Question a");
        expect(refillSecondBrainQuestions).not.toHaveBeenCalled();
    });

    /**
     * Opening the page sends nothing to the AI provider. The first overview is something the
     * person asks for, from a button that sits beside the notice saying where the text goes.
     */
    it("waits to be asked for the first overview, and says where it will be written", async () => {
        mockLoad(overview({ insight: { text: null, verdict: null, generatedAt: null, stale: true } }));
        vi.mocked(refreshSecondBrainInsight).mockResolvedValue({
            success: { text: "A first read.", verdict: "TOO_EARLY", generatedAt: "2026-11-13T09:00:00Z", stale: false },
        });
        renderPage();

        expect(await screen.findByTestId("second-brain-privacy-notice")).toHaveTextContent("SecondBrainPrivacyNotice");
        expect(refreshSecondBrainInsight).not.toHaveBeenCalled();

        userEvent.click(screen.getByTestId("second-brain-overview-write"));
        expect(await screen.findByText("A first read.")).toBeInTheDocument();
        expect(refreshSecondBrainInsight).toHaveBeenCalledTimes(1);
        // Once it is in use the notice has done its job and is not repeated over every overview.
        expect(screen.queryByTestId("second-brain-privacy-notice")).not.toBeInTheDocument();
    });

    /**
     * The page exists to say where the person stands today. An overview the server calls stale
     * (written before the account's current day) is rewritten on the visit, with nobody
     * pressing anything.
     */
    it("rewrites yesterday's overview on the first visit of the day", async () => {
        mockLoad(
            overview({
                insight: { text: "Old read.", verdict: "ON_COURSE", generatedAt: "2026-11-01T09:00:00Z", stale: true },
            }),
        );
        vi.mocked(refreshSecondBrainInsight).mockResolvedValue({
            success: { text: "You are drifting.", verdict: "DRIFTING", generatedAt: "2026-11-13T09:00:00Z", stale: false },
        });
        renderPage();

        expect(await screen.findByText("You are drifting.")).toBeInTheDocument();
        expect(refreshSecondBrainInsight).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId("second-brain-verdict")).toHaveTextContent("SecondBrainVerdictDrifting");
        expect(screen.queryByText("Old read.")).not.toBeInTheDocument();
    });

    it("leaves today's overview alone, so a second visit costs no model call", async () => {
        mockLoad(overview());
        renderPage();

        expect(await screen.findByText("You kept most of the week.")).toBeInTheDocument();
        expect(screen.getByTestId("second-brain-verdict")).toHaveTextContent("SecondBrainVerdictOnCourse");
        expect(refreshSecondBrainInsight).not.toHaveBeenCalled();
    });

    it("draws no label for a verdict it does not know", async () => {
        mockLoad(
            overview({
                insight: {
                    text: "Something new.",
                    verdict: "AHEAD" as never,
                    generatedAt: "2026-11-13T08:00:00Z",
                    stale: false,
                },
            }),
        );
        renderPage();

        expect(await screen.findByText("Something new.")).toBeInTheDocument();
        expect(screen.queryByTestId("second-brain-verdict")).not.toBeInTheDocument();
    });

    it("says the AI is off instead of offering a button that cannot work", async () => {
        mockLoad(overview({ aiAvailable: false, insight: { text: null, verdict: null, generatedAt: null, stale: true } }));
        renderPage();

        expect(await screen.findByText("SecondBrainAiOff")).toBeInTheDocument();
        expect(screen.queryByTestId("second-brain-overview-write")).not.toBeInTheDocument();
        expect(refreshSecondBrainInsight).not.toHaveBeenCalled();
    });

    it("turns a profile answer into a line of the profile", async () => {
        mockLoad(overview());
        const learned = fact("f2", "OBJECTIVE", "Pass the visa interview", "ANSWER");
        vi.mocked(answerSecondBrainQuestion).mockResolvedValue({
            success: {
                question: { ...overview().questions[0], status: "ANSWERED", answer: "Pass the visa interview" },
                learned: [learned],
                notes: [],
            },
        });
        renderPage();

        userEvent.type(await screen.findByTestId("second-brain-answer-input"), "  Pass the visa interview  ");
        const readsBefore = vi.mocked(getSecondBrain).mock.calls.length;
        userEvent.click(screen.getByTestId("second-brain-answer-send"));

        const result = await screen.findByTestId("second-brain-answer-result");
        // It left no notes on things, so there is nothing to read the page again for.
        expect(vi.mocked(getSecondBrain).mock.calls.length).toBe(readsBefore);
        expect(answerSecondBrainQuestion).toHaveBeenCalledWith("q1", "Pass the visa interview", expect.anything());
        expect(within(result).getByText("SecondBrainLearnedTitle")).toBeInTheDocument();
        // A profile answer is the fact itself, so there is nothing for the assistant to act on.
        expect(screen.queryByTestId("second-brain-act")).not.toBeInTheDocument();
        expect(
            within(screen.getByTestId("second-brain-facts-OBJECTIVE")).getByText("Pass the visa interview"),
        ).toBeInTheDocument();
    });

    it("offers a check-in answer to the assistant as a draft", async () => {
        const checkIn = question("q9", "CHECK_IN", "How is your day going?");
        mockLoad(overview({ questions: [checkIn] }));
        vi.mocked(answerSecondBrainQuestion).mockResolvedValue({
            success: { question: { ...checkIn, status: "ANSWERED", answer: "Skipped the gym" }, learned: [], notes: [] },
        });
        renderPage();

        userEvent.type(await screen.findByTestId("second-brain-answer-input"), "Skipped the gym");
        userEvent.click(screen.getByTestId("second-brain-answer-send"));

        userEvent.click(await screen.findByTestId("second-brain-act"));
        expect(openAgentPanelWithDraft).toHaveBeenCalledTimes(1);
        expect(screen.getByText("SecondBrainLearnedNothing")).toBeInTheDocument();
    });

    /**
     * The assistant is hidden until onboarding finishes. A draft handed to it then would sit
     * parked and surface in its input on some later day, about a question long forgotten.
     */
    it("does not offer the hand-off while the assistant is still hidden by onboarding", async () => {
        const checkIn = question("q9", "CHECK_IN", "How is your day going?");
        mockLoad(overview({ questions: [checkIn] }));
        vi.mocked(answerSecondBrainQuestion).mockResolvedValue({
            success: { question: { ...checkIn, status: "ANSWERED", answer: "Skipped the gym" }, learned: [], notes: [] },
        });
        renderPage({ onboarded: false });

        userEvent.type(await screen.findByTestId("second-brain-answer-input"), "Skipped the gym");
        userEvent.click(screen.getByTestId("second-brain-answer-send"));

        expect(await screen.findByTestId("second-brain-answer-result")).toBeInTheDocument();
        expect(screen.queryByTestId("second-brain-act")).not.toBeInTheDocument();
    });

    it("drops a skipped question from the list", async () => {
        const two = [question("q1", "FOLLOW_UP", "First?"), question("q2", "FOLLOW_UP", "Second?")];
        mockLoad(overview({ questions: two }));
        vi.mocked(skipSecondBrainQuestion).mockResolvedValue({ success: { ...two[0], status: "SKIPPED" } });
        renderPage();

        await screen.findByText("First?");
        userEvent.click(screen.getByTestId("second-brain-question-skip"));

        expect(await screen.findByText("Second?")).toBeInTheDocument();
        expect(skipSecondBrainQuestion).toHaveBeenCalledWith("q1", expect.anything());
        await waitFor(() => expect(screen.queryByText("First?")).not.toBeInTheDocument());
    });

    it("reads the page again after a source changes, since a source feeds other blocks", async () => {
        mockLoad(overview());
        vi.mocked(setSecondBrainSource).mockResolvedValue({
            success: overview().sources.map((item) =>
                item.source === "CALENDAR" ? { ...item, enabled: true } : item,
            ),
        });
        renderPage();

        const calendar = await screen.findByTestId("second-brain-source-CALENDAR");
        // Counted from the click: StrictMode reads the page twice on mount, so "twice" would
        // be true before anything was toggled.
        const readsBefore = vi.mocked(getSecondBrain).mock.calls.length;
        userEvent.click(calendar);

        await waitFor(() => expect(setSecondBrainSource).toHaveBeenCalledWith("CALENDAR", true, expect.anything()));
        await waitFor(() => expect(vi.mocked(getSecondBrain).mock.calls.length).toBe(readsBefore + 1));
        await waitFor(() =>
            expect(screen.getByTestId("second-brain-source-CALENDAR")).toHaveAttribute("aria-checked", "true"),
        );
    });

    it("says a block is switched off rather than showing it empty", async () => {
        mockLoad(
            overview({
                routine: null,
                areas: [],
                sources: overview().sources.map((item) =>
                    item.source === "ROUTINES" ? { ...item, enabled: false } : item,
                ),
            }),
        );
        renderPage();

        const routine = await screen.findByTestId("second-brain-routine");
        expect(within(routine).getByText("SecondBrainSourceOffBlock")).toBeInTheDocument();
        expect(within(screen.getByTestId("second-brain-areas")).getByText("SecondBrainSourceOffBlock")).toBeInTheDocument();
    });

    it("adds, edits and removes a profile line", async () => {
        mockLoad(overview());
        vi.mocked(createSecondBrainFact).mockResolvedValue({ success: fact("f3", "ABOUT", "Two kids") });
        vi.mocked(editSecondBrainFact).mockResolvedValue({ success: fact("f3", "ABOUT", "Two kids and a dog") });
        vi.mocked(deleteSecondBrainFact).mockResolvedValue({ success: true });
        renderPage();

        // Every step waits for what the last one drew: user-event v13 does not flush a click's
        // state update before returning.
        userEvent.click(await screen.findByTestId("second-brain-fact-add-ABOUT"));
        userEvent.type(await screen.findByTestId("second-brain-fact-input"), "Two kids");
        userEvent.click(screen.getByRole("button", { name: "Save" }));
        // Wait for the saved row, not for the text: the text is also what sits in the input.
        const about = screen.getByTestId("second-brain-facts-ABOUT");
        const saved = await within(about).findByTestId("second-brain-fact");
        expect(within(saved).getByText("Two kids")).toBeInTheDocument();
        expect(createSecondBrainFact).toHaveBeenCalledWith({ kind: "ABOUT", text: "Two kids" }, expect.anything());

        userEvent.click(within(saved).getByRole("button", { name: "Edit" }));
        const input = await screen.findByTestId("second-brain-fact-input");
        userEvent.clear(input);
        userEvent.type(input, "Two kids and a dog");
        userEvent.click(screen.getByRole("button", { name: "Save" }));
        const edited = await within(about).findByTestId("second-brain-fact");
        expect(within(edited).getByText("Two kids and a dog")).toBeInTheDocument();

        userEvent.click(within(edited).getByRole("button", { name: "Delete" }));
        await waitFor(() => expect(screen.queryByText("Two kids and a dog")).not.toBeInTheDocument());
        expect(deleteSecondBrainFact).toHaveBeenCalledWith("f3", expect.anything());
    });

    it("offers a way back when the page cannot load", async () => {
        // Not `Once`: StrictMode runs the load twice, and both runs have to fail.
        vi.mocked(getSecondBrain).mockResolvedValue({ error: { message: "boom" } });
        renderPage();

        expect(await screen.findByTestId("second-brain-error")).toBeInTheDocument();

        mockLoad(overview());
        userEvent.click(screen.getByRole("button", { name: "TryAgain" }));
        expect(await screen.findByText("You kept most of the week.")).toBeInTheDocument();
    });
});

describe("new things and where lines come from", () => {
    /**
     * A habit created after the first visit gets its own question. The answer is why it
     * started, which becomes a note on the habit; where that note lands is the server's call,
     * so the page reads itself again.
     */
    it("asks about something new like any question, and reads the page again for the note it left", async () => {
        const newThing = question(
            "q7",
            "NEW_THING",
            'You started the habit "Gym". What led you to it, and what usually gets in the way?',
        );
        mockLoad(overview({ questions: [newThing] }));
        vi.mocked(answerSecondBrainQuestion).mockResolvedValue({
            success: {
                question: { ...newThing, status: "ANSWERED", answer: "More energy. Rain stops me." },
                learned: [],
                notes: [note("n9", "More energy. Rain stops me.")],
            },
        });
        renderPage();

        expect(await screen.findByText(newThing.text)).toBeInTheDocument();
        expect(
            within(screen.getByTestId("second-brain-question")).getByText("SecondBrainQuestionKindNewThing"),
        ).toBeInTheDocument();

        // What the server answers once the note is filed under the habit.
        mockLoad(overview({ questions: [], memory: memory() }));
        const readsBefore = vi.mocked(getSecondBrain).mock.calls.length;
        userEvent.type(screen.getByTestId("second-brain-answer-input"), "More energy. Rain stops me.");
        userEvent.click(screen.getByTestId("second-brain-answer-send"));

        const notes = await screen.findByTestId("second-brain-answer-notes");
        expect(notes).toHaveTextContent("Gym");
        expect(screen.queryByText("SecondBrainLearnedNothing")).not.toBeInTheDocument();
        // Why a thing started is a note, not a request, so there is nothing to hand over.
        expect(screen.queryByTestId("second-brain-act")).not.toBeInTheDocument();
        await waitFor(() => expect(vi.mocked(getSecondBrain).mock.calls.length).toBe(readsBefore + 1));
        expect(await screen.findAllByTestId("second-brain-memory-group")).toHaveLength(2);
    });

    it("says which profile lines the assistant wrote, and says nothing of the ones typed", async () => {
        mockLoad(
            overview({
                facts: [fact("f1", "LIKE", "Cooking on Sundays"), fact("f2", "ABOUT", "Has a daughter", "ASSISTANT")],
            }),
        );
        renderPage();

        const about = await screen.findByTestId("second-brain-facts-ABOUT");
        expect(within(about).getByTestId("second-brain-fact-origin")).toHaveTextContent("SecondBrainFromAssistant");
        expect(
            within(screen.getByTestId("second-brain-facts-LIKE")).queryByTestId("second-brain-fact-origin"),
        ).not.toBeInTheDocument();
    });
});

describe("what Beyou remembers", () => {
    const rowWith = (text: string) =>
        screen.getAllByTestId("second-brain-note").find((row) => row.textContent?.includes(text)) as HTMLElement;

    it("groups the notes by category, each thing with its timeline and each note with where it came from", async () => {
        mockLoad(overview({ memory: memory() }));
        renderPage();

        const groups = await screen.findAllByTestId("second-brain-memory-group");
        expect(groups).toHaveLength(2);
        expect(within(groups[0]).getByRole("heading", { level: 3 })).toHaveTextContent("Health");
        expect(within(groups[1]).getByRole("heading", { level: 3 })).toHaveTextContent("SecondBrainMemoryOtherGroup");

        const subjects = within(groups[0]).getAllByTestId("second-brain-memory-subject");
        expect(subjects.map((subject) => within(subject).getByRole("heading", { level: 4 }).textContent)).toEqual([
            "Health",
            "Gym",
            "Swimming",
        ]);
        // Oldest first, as the server sends them: a change reads as the next line.
        const gym = within(subjects[1]).getAllByTestId("second-brain-note");
        expect(gym[0]).toHaveTextContent("Wants more energy for work");
        expect(gym[1]).toHaveTextContent("Rain is what stops it");
        expect(within(gym[0]).getByTestId("second-brain-note-origin")).toHaveTextContent("SecondBrainFactFromAnswer");

        // The habit is gone, and its name alone would not say so.
        expect(within(subjects[2]).getByTestId("second-brain-memory-deleted")).toHaveTextContent(
            "SecondBrainSubjectDeletedHabit",
        );
        expect(within(subjects[0]).queryByTestId("second-brain-memory-deleted")).not.toBeInTheDocument();
        expect(within(subjects[0]).getByText("SecondBrainSubjectCategory")).toBeInTheDocument();
        expect(within(subjects[0]).getByTestId("second-brain-note-origin")).toHaveTextContent("SecondBrainFromAssistant");
        expect(within(groups[1]).getByTestId("second-brain-note-origin")).toHaveTextContent("SecondBrainNoteFromYou");
    });

    it("says where notes come from while there are none", async () => {
        mockLoad(overview());
        renderPage();

        expect(await screen.findByTestId("second-brain-memory-empty")).toHaveTextContent("SecondBrainMemoryEmpty");
        expect(screen.queryByTestId("second-brain-memory-group")).not.toBeInTheDocument();
    });

    /** An edit keeps where the note came from. The page shows what the server says, not a guess. */
    it("edits a note in place, Enter saving it, and shows the origin the server kept", async () => {
        mockLoad(overview({ memory: memory() }));
        vi.mocked(editSecondBrainNote).mockResolvedValue({ success: note("n3", "Rain and cold stop it", "ANSWER") });
        renderPage();

        await screen.findAllByTestId("second-brain-note");
        userEvent.click(within(rowWith("Rain is what stops it")).getByRole("button", { name: "Edit" }));
        const input = await screen.findByTestId("second-brain-note-input");
        userEvent.clear(input);
        userEvent.type(input, "Rain and cold stop it{enter}");

        await waitFor(() => expect(screen.queryByTestId("second-brain-note-input")).not.toBeInTheDocument());
        expect(editSecondBrainNote).toHaveBeenCalledWith("n3", "Rain and cold stop it", expect.anything());
        const edited = rowWith("Rain and cold stop it");
        expect(within(edited).getByTestId("second-brain-note-origin")).toHaveTextContent("SecondBrainFactFromAnswer");
        expect(screen.queryByText("Rain is what stops it")).not.toBeInTheDocument();
    });

    it("deletes a note at once, and a thing left with no notes goes with it", async () => {
        mockLoad(overview({ memory: memory() }));
        vi.mocked(deleteSecondBrainNote).mockResolvedValue({ success: true });
        renderPage();

        await screen.findAllByTestId("second-brain-note");
        userEvent.click(within(rowWith("Stopped when the pool closed")).getByRole("button", { name: "Delete" }));

        await waitFor(() => expect(screen.queryByText("Swimming")).not.toBeInTheDocument());
        expect(deleteSecondBrainNote).toHaveBeenCalledWith("n4", expect.anything());
        // Like a profile line: no dialog in between.
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(screen.getAllByTestId("second-brain-memory-subject")).toHaveLength(3);
    });

    it("reads the page again when the note was already gone", async () => {
        mockLoad(overview({ memory: memory() }));
        vi.mocked(deleteSecondBrainNote).mockResolvedValue({ error: { errorKey: "SECOND_BRAIN_NOTE_NOT_FOUND" } });
        renderPage();

        await screen.findAllByTestId("second-brain-note");
        const readsBefore = vi.mocked(getSecondBrain).mock.calls.length;
        userEvent.click(within(rowWith("Wants more energy")).getByRole("button", { name: "Delete" }));

        await waitFor(() => expect(vi.mocked(getSecondBrain).mock.calls.length).toBe(readsBefore + 1));
    });
});

describe("the assistant's old note", () => {
    it("is not shown once nothing is left of it", async () => {
        mockLoad(overview());
        renderPage();

        await screen.findByTestId("second-brain-memory");
        expect(screen.queryByTestId("second-brain-old-note")).not.toBeInTheDocument();
    });

    it("keeps a line in the profile, sending it back exactly as it came", async () => {
        mockLoad(overview({ oldNote: ["Has two kids.", "Likes tea."] }));
        vi.mocked(keepSecondBrainOldNoteLine).mockResolvedValue({
            success: { lines: ["Likes tea."], fact: fact("f9", "ABOUT", "Has two kids.", "OLD_NOTE") },
        });
        renderPage();

        const lines = await screen.findAllByTestId("second-brain-old-note-line");
        userEvent.click(within(lines[0]).getByTestId("second-brain-old-note-keep"));

        await waitFor(() => expect(screen.getAllByTestId("second-brain-old-note-line")).toHaveLength(1));
        expect(keepSecondBrainOldNoteLine).toHaveBeenCalledWith("Has two kids.", expect.anything());
        const about = screen.getByTestId("second-brain-facts-ABOUT");
        expect(within(about).getByText("Has two kids.")).toBeInTheDocument();
        expect(within(about).getByTestId("second-brain-fact-origin")).toHaveTextContent("SecondBrainFactFromOldNote");
    });

    it("says the profile is full, in the block, and leaves the line where it was", async () => {
        mockLoad(overview({ oldNote: ["Has two kids."] }));
        vi.mocked(keepSecondBrainOldNoteLine).mockResolvedValue({
            error: { errorKey: "SECOND_BRAIN_FACT_LIMIT_REACHED" },
        });
        renderPage();

        userEvent.click(await screen.findByTestId("second-brain-old-note-keep"));

        expect(await screen.findByTestId("second-brain-old-note-full")).toHaveTextContent(
            "SECOND_BRAIN_FACT_LIMIT_REACHED",
        );
        expect(screen.getByTestId("second-brain-old-note-line")).toHaveTextContent("Has two kids.");
    });

    it("drops a line, and the block goes once none is left", async () => {
        mockLoad(overview({ oldNote: ["Has two kids."] }));
        vi.mocked(discardSecondBrainOldNoteLine).mockResolvedValue({ success: { lines: [], fact: null } });
        renderPage();

        userEvent.click(await screen.findByTestId("second-brain-old-note-discard"));

        await waitFor(() => expect(screen.queryByTestId("second-brain-old-note")).not.toBeInTheDocument());
        expect(discardSecondBrainOldNoteLine).toHaveBeenCalledWith("Has two kids.", expect.anything());
        expect(within(screen.getByTestId("second-brain-facts-ABOUT")).queryByTestId("second-brain-fact")).not.toBeInTheDocument();
    });

    it("asks before deleting the whole note", async () => {
        mockLoad(overview({ oldNote: ["Has two kids.", "Likes tea."] }));
        vi.mocked(deleteSecondBrainOldNote).mockResolvedValue({ success: true });
        renderPage();

        userEvent.click(await screen.findByTestId("second-brain-old-note-clear"));
        const dialog = await screen.findByRole("dialog");
        expect(dialog).toHaveTextContent("SecondBrainOldNoteClearBody");
        expect(deleteSecondBrainOldNote).not.toHaveBeenCalled();

        userEvent.click(within(dialog).getByTestId("second-brain-old-note-clear-confirm"));

        await waitFor(() => expect(screen.queryByTestId("second-brain-old-note")).not.toBeInTheDocument());
        expect(deleteSecondBrainOldNote).toHaveBeenCalledTimes(1);
    });
});

/** A full week as the wire contract writes it: 23 to 29 November 2026, a Monday to a Sunday. */
const review = (patch: Partial<SecondBrainWeeklyReview> = {}): SecondBrainWeeklyReview => ({
    id: "r2",
    weekStart: "2026-11-23",
    weekEnd: "2026-11-29",
    routine: {
        asked: 41,
        checked: 30,
        skipped: 4,
        percent: 81,
        previousPercent: 74,
        days: [
            { date: "2026-11-23", asked: 6, checked: 5, skipped: 0 },
            { date: "2026-11-24", asked: 6, checked: 6, skipped: 0 },
            { date: "2026-11-25", asked: 6, checked: 4, skipped: 1 },
            { date: "2026-11-26", asked: 6, checked: 5, skipped: 1 },
            { date: "2026-11-27", asked: 6, checked: 4, skipped: 2 },
            { date: "2026-11-28", asked: 6, checked: 6, skipped: 0 },
            { date: "2026-11-29", asked: 0, checked: 0, skipped: 0 },
        ],
        slipping: [{ name: "Gym", asked: 5, checked: 1, skipped: 2 }],
        steady: [{ name: "Read", asked: 7, checked: 7, skipped: 0 }],
        recovered: ["Meditate"],
        newlySlipping: ["Gym"],
    },
    goals: {
        completed: [{ name: "Run 5k" }],
        moved: [{ name: "Read 12 books", unit: "books", from: 3, to: 5, target: 12 }],
        behind: [{ name: "Save 5000", daysRemaining: 12 }],
    },
    areas: [
        { categoryId: "c1", name: "Health", iconId: null, percent: 60, previousPercent: 80 },
        { categoryId: "c2", name: "Study", iconId: null, percent: 70, previousPercent: 70 },
    ],
    mood: { average: 3.8, previousAverage: 3.2, daysLogged: 5 },
    text: "A steady week with one soft spot.",
    intention: null,
    previousIntention: "Train on Tuesday instead",
    seenAt: null,
    createdAt: "2026-11-30T11:00:04Z",
    ...patch,
});

const olderReview = (patch: Partial<SecondBrainWeeklyReview> = {}): SecondBrainWeeklyReview =>
    review({
        id: "r1",
        weekStart: "2026-11-16",
        weekEnd: "2026-11-22",
        text: "The week before.",
        intention: "Train on Tuesday instead",
        previousIntention: null,
        ...patch,
    });

const driftItem = (patch: Partial<SecondBrainDriftItem> = {}): SecondBrainDriftItem => ({
    kind: "HABIT_SLIPPING",
    subjectType: "HABIT",
    subjectId: "h1",
    name: "Gym",
    asked: 5,
    checked: 1,
    daysRemaining: null,
    days: null,
    ...patch,
});

const patternItem = (patch: Partial<SecondBrainPattern> = {}): SecondBrainPattern => ({
    kind: "WEEKDAY_MISS",
    subjectType: "HABIT",
    subjectId: "h1",
    name: "Gym",
    weekday: 1,
    asked: 6,
    missed: 5,
    skipped: null,
    fromPercent: null,
    toPercent: null,
    weeks: null,
    ...patch,
});

/** Eight closed weeks ending with the reviewed one, the second with nothing asked. */
const eightWeeks = () =>
    ["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"].map(
        (weekStart, index) => ({ weekStart, percent: index === 1 ? null : 60 + index * 3 }),
    );

describe("the week that closed", () => {
    it("draws the review: the week against the one before, day by day, and what moved", async () => {
        mockLoad(overview({ review: review() }));
        renderPage();

        const block = await screen.findByTestId("second-brain-review");
        expect(within(block).getByText("A steady week with one soft spot.")).toBeInTheDocument();
        expect(within(block).getByText("SecondBrainReviewWeekRange")).toBeInTheDocument();
        expect(within(block).getByTestId("second-brain-review-percent")).toHaveTextContent("SecondBrainReviewPercent");
        expect(within(block).getByTestId("second-brain-review-delta")).toHaveTextContent("SecondBrainRoutineUp");

        // Seven days in words for whoever cannot see the bars, and a bar only where there was
        // something to do: Sunday had nothing on.
        const days = within(block).getByTestId("second-brain-review-days");
        expect(within(days).getAllByRole("listitem")).toHaveLength(7);
        expect(within(days).getAllByTestId("second-brain-bar-fill")).toHaveLength(6);
        expect(within(days).getAllByText("SecondBrainReviewDay")).toHaveLength(6);
        expect(within(days).getByText("SecondBrainReviewDayEmpty")).toBeInTheDocument();

        expect(within(within(block).getByTestId("second-brain-review-slipping")).getByText("Gym")).toBeInTheDocument();
        expect(within(within(block).getByTestId("second-brain-review-steady")).getByText("Read")).toBeInTheDocument();
        expect(within(block).getByTestId("second-brain-review-recovered")).toHaveTextContent("Meditate");
        expect(within(block).getByTestId("second-brain-review-newly-slipping")).toHaveTextContent("Gym");

        const goals = within(block).getByTestId("second-brain-review-goals");
        expect(within(goals).getByText("SecondBrainReviewGoalCompleted")).toBeInTheDocument();
        expect(within(goals).getByText("SecondBrainReviewGoalMoved")).toBeInTheDocument();
        expect(within(goals).getByText("SecondBrainReviewGoalBehind")).toBeInTheDocument();

        // Health moved. Study held level, which is not news.
        const areas = within(block).getByTestId("second-brain-review-areas");
        expect(within(areas).getByText("Health")).toBeInTheDocument();
        expect(within(areas).queryByText("Study")).not.toBeInTheDocument();

        expect(within(block).getByTestId("second-brain-review-mood")).toHaveTextContent("SecondBrainReviewMoodAgainst");
        expect(within(block).getByTestId("second-brain-review-previous-intention")).toHaveTextContent(
            "SecondBrainReviewPreviousIntention",
        );
        expect(within(block).getByTestId("second-brain-review-intention-input")).toHaveValue("");
    });

    /** A review with no paragraph is a whole review: the AI side was off, or the call failed. */
    it("draws a review without its paragraph, and one whose sources were off", async () => {
        mockLoad(overview({ review: review({ text: null, routine: null, goals: null, areas: [], mood: null, previousIntention: null }) }));
        renderPage();

        const block = await screen.findByTestId("second-brain-review");
        expect(within(block).getByText("SecondBrainReviewNoRoutine")).toBeInTheDocument();
        expect(within(block).queryByTestId("second-brain-review-text")).not.toBeInTheDocument();
        expect(within(block).queryByTestId("second-brain-review-days")).not.toBeInTheDocument();
        expect(within(block).queryByTestId("second-brain-review-goals")).not.toBeInTheDocument();
        expect(within(block).getByTestId("second-brain-review-intention-input")).toBeInTheDocument();
    });

    /** Also what a server from before the weekly review looks like: none of the six fields. */
    it("says when the first review and the first patterns come, while there are none", async () => {
        mockLoad(overview());
        renderPage();

        expect(await screen.findByTestId("second-brain-review-empty")).toHaveTextContent("SecondBrainReviewEmpty");
        expect(screen.getByTestId("second-brain-patterns-empty")).toHaveTextContent("SecondBrainPatternsEmpty");
        expect(screen.queryByTestId("second-brain-drift")).not.toBeInTheDocument();
        expect(screen.queryByTestId("second-brain-review-earlier")).not.toBeInTheDocument();
        expect(writeSecondBrainReview).not.toHaveBeenCalled();
        expect(markSecondBrainReviewSeen).not.toHaveBeenCalled();
    });

    /**
     * The request may end in a model call. StrictMode runs the load twice and a source toggle
     * reads the page again, and the server goes on saying "due" for a week whose paragraph
     * keeps failing, so each of those would be another request without the once.
     */
    it("asks for the review once a visit when one is due, and puts it on the page", async () => {
        mockLoad(overview({ review: null, reviewDue: true }));
        vi.mocked(writeSecondBrainReview).mockResolvedValue({ success: review({ text: null }) });
        vi.mocked(setSecondBrainSource).mockResolvedValue({ success: overview().sources });
        renderPage();

        expect(await screen.findByTestId("second-brain-review-percent")).toBeInTheDocument();
        expect(screen.queryByTestId("second-brain-review-empty")).not.toBeInTheDocument();
        expect(writeSecondBrainReview).toHaveBeenCalledTimes(1);

        // A quiet read that still says "due" (the paragraph is still missing) does not ask again.
        mockLoad(overview({ review: review({ text: null }), reviewDue: true }));
        const readsBefore = vi.mocked(getSecondBrain).mock.calls.length;
        userEvent.click(screen.getByTestId("second-brain-source-CALENDAR"));
        await waitFor(() => expect(vi.mocked(getSecondBrain).mock.calls.length).toBe(readsBefore + 1));
        expect(writeSecondBrainReview).toHaveBeenCalledTimes(1);
    });

    /**
     * The server goes on saying "due" for a week whose paragraph keeps failing, and each ask
     * spends a request of the hourly budget. The page remembers when it last asked, for the
     * browser session, the way it does for the question refill.
     */
    it("does not ask for the review again when the person walks out and back in within the hour", async () => {
        mockLoad(overview({ review: null, reviewDue: true }));
        vi.mocked(writeSecondBrainReview).mockResolvedValue({ error: { message: "The model is not answering." } });
        const first = renderPage();
        await waitFor(() => expect(writeSecondBrainReview).toHaveBeenCalledTimes(1));
        first.unmount();

        const readsBefore = vi.mocked(getSecondBrain).mock.calls.length;
        renderPage();

        expect(await screen.findByTestId("second-brain-review-empty")).toBeInTheDocument();
        expect(vi.mocked(getSecondBrain).mock.calls.length).toBeGreaterThan(readsBefore);
        expect(writeSecondBrainReview).toHaveBeenCalledTimes(1);
    });

    it("asks for the review again on a visit more than an hour after the last ask", async () => {
        const start = Date.now();
        const clock = vi.spyOn(Date, "now").mockReturnValue(start);
        try {
            mockLoad(overview({ review: null, reviewDue: true }));
            vi.mocked(writeSecondBrainReview).mockResolvedValue({ error: { message: "The model is not answering." } });
            const first = renderPage();
            await waitFor(() => expect(writeSecondBrainReview).toHaveBeenCalledTimes(1));
            first.unmount();

            // Exactly an hour on is still inside the pause. A millisecond more is past it.
            clock.mockReturnValue(start + SECOND_BRAIN_REVIEW_WRITE_EVERY_MS);
            const second = renderPage();
            await screen.findByTestId("second-brain-review-empty");
            expect(writeSecondBrainReview).toHaveBeenCalledTimes(1);
            second.unmount();

            clock.mockReturnValue(start + SECOND_BRAIN_REVIEW_WRITE_EVERY_MS + 1);
            vi.mocked(writeSecondBrainReview).mockResolvedValue({ success: review() });
            renderPage();

            expect(await screen.findByTestId("second-brain-review-text")).toHaveTextContent("A steady week with one soft spot.");
            expect(writeSecondBrainReview).toHaveBeenCalledTimes(2);
        } finally {
            clock.mockRestore();
        }
    });

    it("leaves a week alone when the server does not say a review is due", async () => {
        mockLoad(overview({ review: review(), reviewDue: false }));
        renderPage();

        await screen.findByTestId("second-brain-review-percent");
        expect(writeSecondBrainReview).not.toHaveBeenCalled();
    });

    /** 204: the week has nothing to say. Not an error, and nothing to draw. */
    it("keeps the empty state when the week that closed had nothing in it", async () => {
        mockLoad(overview({ review: null, reviewDue: true }));
        vi.mocked(writeSecondBrainReview).mockResolvedValue({ success: null });
        renderPage();

        await waitFor(() => expect(writeSecondBrainReview).toHaveBeenCalledTimes(1));
        expect(await screen.findByTestId("second-brain-review-empty")).toBeInTheDocument();
    });

    /** Nobody asked for this write, so its failure is not put in front of them. */
    it("says nothing when the automatic review write fails", async () => {
        mockLoad(overview({ review: review({ id: "r1", text: "The week before." }), reviewDue: true }));
        vi.mocked(writeSecondBrainReview).mockResolvedValue({ error: { message: "boom" } });
        renderPage();

        await waitFor(() => expect(writeSecondBrainReview).toHaveBeenCalledTimes(1));
        expect(await screen.findByText("The week before.")).toBeInTheDocument();
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("reports an unread review as seen once, and a read one never", async () => {
        mockLoad(overview({ review: review() }));
        const first = renderPage();

        await screen.findByTestId("second-brain-review-percent");
        await waitFor(() => expect(markSecondBrainReviewSeen).toHaveBeenCalledTimes(1));
        expect(markSecondBrainReviewSeen).toHaveBeenCalledWith("r2", expect.anything());
        first.unmount();

        vi.mocked(markSecondBrainReviewSeen).mockClear();
        mockLoad(overview({ review: review({ seenAt: "2026-11-30T12:00:00Z" }) }));
        renderPage();

        await screen.findByTestId("second-brain-review-percent");
        expect(markSecondBrainReviewSeen).not.toHaveBeenCalled();
    });

    it("saves what the person wants from the week ahead, trimmed", async () => {
        mockLoad(overview({ review: review() }));
        vi.mocked(setSecondBrainReviewIntention).mockResolvedValue({
            success: review({ intention: "Gym before work" }),
        });
        renderPage();

        const input = await screen.findByTestId("second-brain-review-intention-input");
        expect(screen.getByTestId("second-brain-review-intention-save")).toBeDisabled();
        userEvent.type(input, "  Gym before work ");
        userEvent.click(screen.getByTestId("second-brain-review-intention-save"));

        expect(await screen.findByTestId("second-brain-review-intention-saved")).toBeInTheDocument();
        expect(setSecondBrainReviewIntention).toHaveBeenCalledWith("r2", "Gym before work", expect.anything());
        // The field ends on what the server kept, which is the trimmed text.
        await waitFor(() =>
            expect(screen.getByTestId("second-brain-review-intention-input")).toHaveValue("Gym before work"),
        );
        // Nothing left to save until it changes again.
        expect(screen.getByTestId("second-brain-review-intention-save")).toBeDisabled();
    });

    /** A newer review was written on another device: this one's week ahead is over. */
    it("reads the page again when the review no longer takes an intention", async () => {
        mockLoad(overview({ review: review() }));
        vi.mocked(setSecondBrainReviewIntention).mockResolvedValue({
            error: { errorKey: "SECOND_BRAIN_REVIEW_CLOSED" },
        });
        renderPage();

        userEvent.type(await screen.findByTestId("second-brain-review-intention-input"), "Too late");
        const readsBefore = vi.mocked(getSecondBrain).mock.calls.length;
        userEvent.click(screen.getByTestId("second-brain-review-intention-save"));

        await waitFor(() => expect(vi.mocked(getSecondBrain).mock.calls.length).toBe(readsBefore + 1));
        expect(screen.queryByTestId("second-brain-review-intention-saved")).not.toBeInTheDocument();
    });

    /**
     * The first visit after a week closes, before its review exists (or in a week that will get
     * none): the newest review on record is a week old, and its week ahead is over.
     */
    it("takes no intention on a review whose week ahead is over, even when it is the newest", async () => {
        const aWeekOn = [...eightWeeks().slice(1), { weekStart: "2026-11-30", percent: 58 }];
        mockLoad(
            overview({
                review: review({ intention: "Train on Tuesday instead", seenAt: "2026-11-30T12:00:00Z" }),
                weeks: aWeekOn,
            }),
        );
        renderPage();

        const block = await screen.findByTestId("second-brain-review");
        expect(within(block).getByTestId("second-brain-review-intention-kept")).toBeInTheDocument();
        expect(within(block).queryByTestId("second-brain-review-intention-input")).not.toBeInTheDocument();
    });

    it("keeps taking an intention on the review of the last closed week", async () => {
        mockLoad(overview({ review: review({ seenAt: "2026-11-30T12:00:00Z" }), weeks: eightWeeks() }));
        renderPage();

        expect(await screen.findByTestId("second-brain-review-intention-input")).toBeInTheDocument();
    });

    /**
     * A quiet read (here the one the assistant's refresh sets off) was in flight when a write
     * came back. Its answer is older than the write, so the page reads once more.
     */
    it("reads again when a write lands while a read is in flight, so the older answer does not win", async () => {
        mockLoad(overview({ review: review({ seenAt: "2026-11-30T12:00:00Z" }) }));
        renderPage();
        const input = await screen.findByTestId("second-brain-review-intention-input");

        // The read that will be overtaken: it answers with the review as it was before the save.
        let answerOldRead: (value: { success: SecondBrainOverview }) => void = () => {};
        vi.mocked(getSecondBrain).mockReturnValueOnce(new Promise((resolve) => (answerOldRead = resolve)));
        const readsBefore = vi.mocked(getSecondBrain).mock.calls.length;
        act(() => refreshSecondBrain());
        await waitFor(() => expect(vi.mocked(getSecondBrain).mock.calls.length).toBe(readsBefore + 1));

        vi.mocked(setSecondBrainReviewIntention).mockResolvedValue({
            success: review({ intention: "Gym before work", seenAt: "2026-11-30T12:00:00Z" }),
        });
        userEvent.type(input, "Gym before work");
        userEvent.click(screen.getByTestId("second-brain-review-intention-save"));
        expect(await screen.findByTestId("second-brain-review-intention-saved")).toBeInTheDocument();

        // Every read from here on knows the saved intention.
        mockLoad(overview({ review: review({ intention: "Gym before work", seenAt: "2026-11-30T12:00:00Z" }) }));
        await act(async () => {
            answerOldRead({ success: overview({ review: review({ seenAt: "2026-11-30T12:00:00Z" }) }) });
        });

        await waitFor(() => expect(vi.mocked(getSecondBrain).mock.calls.length).toBe(readsBefore + 2));
        expect(screen.getByTestId("second-brain-review-intention-input")).toHaveValue("Gym before work");
    });

    it("fetches the earlier weeks the first time somebody pages back, and only then", async () => {
        mockLoad(overview({ review: review({ seenAt: "2026-11-30T12:00:00Z" }) }));
        // The newest comes in the list too, in an older copy. The page's own copy wins.
        vi.mocked(getSecondBrainReviews).mockResolvedValue({ success: [review({ text: "Stale copy." }), olderReview()] });
        renderPage();

        await screen.findByText("A steady week with one soft spot.");
        expect(getSecondBrainReviews).not.toHaveBeenCalled();
        expect(screen.getByTestId("second-brain-review-later")).toBeDisabled();

        userEvent.click(screen.getByTestId("second-brain-review-earlier"));
        expect(await screen.findByText("The week before.")).toBeInTheDocument();
        expect(getSecondBrainReviews).toHaveBeenCalledWith(12, expect.anything());
        expect(screen.getByTestId("second-brain-review-week")).toHaveAttribute("data-week", "2026-11-16");
        // An older week's "week ahead" is over: what was wanted is read, and there is no field.
        expect(screen.getByTestId("second-brain-review-intention-kept")).toHaveTextContent("SecondBrainReviewIntentionKept");
        expect(screen.queryByTestId("second-brain-review-intention-input")).not.toBeInTheDocument();
        // It was unread too, and paging to it is seeing it.
        await waitFor(() => expect(markSecondBrainReviewSeen).toHaveBeenCalledWith("r1", expect.anything()));
        expect(markSecondBrainReviewSeen).toHaveBeenCalledTimes(1);
        // That was the oldest.
        expect(screen.getByTestId("second-brain-review-earlier")).toBeDisabled();

        userEvent.click(screen.getByTestId("second-brain-review-later"));
        expect(await screen.findByText("A steady week with one soft spot.")).toBeInTheDocument();
        expect(screen.queryByText("Stale copy.")).not.toBeInTheDocument();
        expect(screen.getByTestId("second-brain-review-intention-input")).toBeInTheDocument();

        userEvent.click(screen.getByTestId("second-brain-review-earlier"));
        expect(await screen.findByText("The week before.")).toBeInTheDocument();
        expect(getSecondBrainReviews).toHaveBeenCalledTimes(1);
    });
});

describe("drift and patterns", () => {
    it("names what the person is drifting from, and hands each to the assistant in their own voice", async () => {
        mockLoad(
            overview({
                drift: [
                    driftItem({ kind: "GONE_QUIET", subjectType: null, subjectId: null, name: null, asked: null, checked: null, days: 4 }),
                    driftItem(),
                    driftItem({ kind: "GOAL_BEHIND", subjectType: "GOAL", subjectId: "g1", name: "Save 5000", asked: null, checked: null, daysRemaining: -2 }),
                ],
            }),
        );
        renderPage();

        const block = await screen.findByTestId("second-brain-drift");
        const items = within(block).getAllByTestId("second-brain-drift-item");
        expect(items.map((item) => item.textContent)).toEqual([
            expect.stringContaining("SecondBrainDriftGoneQuiet"),
            expect.stringContaining("SecondBrainDriftHabit"),
            expect.stringContaining("SecondBrainDriftGoalOverdue"),
        ]);

        userEvent.click(within(items[1]).getByTestId("second-brain-drift-talk"));
        expect(openAgentPanelWithDraft).toHaveBeenCalledWith("SecondBrainDriftHabitDraft");
    });

    /** A kind from a newer server has no sentence here, and a block of nothing is not drawn. */
    it("leaves out what it cannot word, and the block with it", async () => {
        mockLoad(overview({ drift: [driftItem({ kind: "TASK_PILE" as never })] }));
        renderPage();

        await screen.findByTestId("second-brain-overview");
        expect(screen.queryByTestId("second-brain-drift")).not.toBeInTheDocument();
    });

    it("does not offer the assistant from drift or patterns while onboarding still hides it", async () => {
        mockLoad(overview({ drift: [driftItem()], patterns: [patternItem()], weeks: eightWeeks() }));
        renderPage({ onboarded: false });

        await screen.findByTestId("second-brain-drift");
        expect(screen.getByTestId("second-brain-pattern")).toBeInTheDocument();
        expect(screen.queryByTestId("second-brain-drift-talk")).not.toBeInTheDocument();
        expect(screen.queryByTestId("second-brain-pattern-talk")).not.toBeInTheDocument();
    });

    it("draws the eight weeks and says each pattern in words, with its label and the assistant", async () => {
        mockLoad(
            overview({
                weeks: eightWeeks(),
                patterns: [
                    patternItem(),
                    patternItem({ kind: "LONG_STEADY", subjectId: "h2", name: "Read", weekday: null, asked: null, missed: null, weeks: 6 }),
                    patternItem({ kind: "MOOD_LINK", subjectType: null, subjectId: null, name: null, weekday: null, asked: null, missed: null, fromPercent: 40, toPercent: 85 }),
                    patternItem({ kind: "SEASONAL" as never }),
                ],
            }),
        );
        renderPage();

        const block = await screen.findByTestId("second-brain-patterns");
        // Eight weeks in words, and a bar for each week that had something asked.
        const weeks = within(block).getByTestId("second-brain-patterns-weeks");
        expect(within(weeks).getAllByRole("listitem")).toHaveLength(8);
        expect(within(weeks).getAllByTestId("second-brain-bar-fill")).toHaveLength(7);
        expect(within(weeks).getByText("SecondBrainPatternWeekEmpty")).toBeInTheDocument();

        // The kind this build does not know is left out.
        const patterns = within(block).getAllByTestId("second-brain-pattern");
        expect(patterns).toHaveLength(3);
        expect(patterns[0]).toHaveTextContent("SecondBrainPatternKindWeekdayMiss");
        expect(patterns[0]).toHaveTextContent("SecondBrainPatternWeekdayMiss1");
        expect(patterns[1]).toHaveTextContent("SecondBrainPatternLongSteady");
        expect(patterns[2]).toHaveTextContent("SecondBrainPatternMoodLink");
        expect(within(block).queryByTestId("second-brain-patterns-empty")).not.toBeInTheDocument();

        userEvent.click(within(patterns[0]).getByTestId("second-brain-pattern-talk"));
        expect(openAgentPanelWithDraft).toHaveBeenCalledWith("SecondBrainPatternWeekdayMissDraft1");
    });

    it("tells weeks with history and no pattern apart from no history at all", async () => {
        mockLoad(overview({ weeks: eightWeeks(), patterns: [] }));
        const first = renderPage();

        expect(await screen.findByTestId("second-brain-patterns-empty")).toHaveTextContent("SecondBrainPatternsNothing");
        expect(screen.getByTestId("second-brain-patterns-weeks")).toBeInTheDocument();
        first.unmount();

        // A new account: eight weeks, none with anything asked. No bars, and the other sentence.
        mockLoad(overview({ weeks: eightWeeks().map((week) => ({ ...week, percent: null })), patterns: [] }));
        renderPage();

        expect(await screen.findByTestId("second-brain-patterns-empty")).toHaveTextContent("SecondBrainPatternsEmpty");
        expect(screen.queryByTestId("second-brain-patterns-weeks")).not.toBeInTheDocument();
    });

    /** Unlike a new-thing answer: "I stopped because the gym closed" usually ends in something to change. */
    it("offers a drift answer to the assistant", async () => {
        const drifting = question("q8", "DRIFT", 'You did "Gym" 1 of the last 5 times it came up. Did you stop, or is something else going on?');
        mockLoad(overview({ questions: [drifting] }));
        vi.mocked(answerSecondBrainQuestion).mockResolvedValue({
            success: {
                question: { ...drifting, status: "ANSWERED", answer: "The gym closed." },
                learned: [],
                notes: [note("n9", "The gym closed.")],
            },
        });
        renderPage();

        expect(await screen.findByText(drifting.text)).toBeInTheDocument();
        expect(within(screen.getByTestId("second-brain-question")).getByText("SecondBrainQuestionKindDrift")).toBeInTheDocument();
        userEvent.type(screen.getByTestId("second-brain-answer-input"), "The gym closed.");
        userEvent.click(screen.getByTestId("second-brain-answer-send"));

        expect(await screen.findByTestId("second-brain-answer-notes")).toHaveTextContent("Gym");
        userEvent.click(screen.getByTestId("second-brain-act"));
        expect(openAgentPanelWithDraft).toHaveBeenCalledTimes(1);
    });
});

describe("the email switch and turning the AI off", () => {
    it("saves the email switch as a notification preference and shows what the server kept", async () => {
        mockLoad(overview({ emailAlerts: false }));
        vi.mocked(updateNotificationPreferences).mockResolvedValue({ data: { secondBrainEmail: true } });
        renderPage();

        // The test id is on the control itself, a switch, because the end-to-end suite reads
        // it with `toBeChecked()`.
        const alerts = await screen.findByTestId("second-brain-email-alerts");
        expect(alerts).toHaveAttribute("role", "switch");
        expect(alerts).not.toBeChecked();
        expect(alerts).toHaveAccessibleName("SecondBrainAlertsTitle");
        expect(alerts).toHaveAccessibleDescription("SecondBrainAlertsDetail");
        userEvent.click(alerts);

        // One press saves it. Unlike turning the AI off, nothing is asked first.
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        await waitFor(() => expect(screen.getByTestId("second-brain-email-alerts")).toBeChecked());
        expect(updateNotificationPreferences).toHaveBeenCalledTimes(1);
        expect(updateNotificationPreferences).toHaveBeenCalledWith({ secondBrainEmail: true });
    });

    it("leaves the email switch where it was when the save fails", async () => {
        mockLoad(overview({ emailAlerts: true }));
        vi.mocked(updateNotificationPreferences).mockResolvedValue({ error: { errorKey: "UnexpectedError" } });
        renderPage();

        userEvent.click(await screen.findByTestId("second-brain-email-alerts"));

        await waitFor(() => expect(updateNotificationPreferences).toHaveBeenCalledWith({ secondBrainEmail: false }));
        expect(screen.getByTestId("second-brain-email-alerts")).toHaveAttribute("aria-checked", "true");
    });

    it("asks before turning the AI off, then brings the first-overview button back", async () => {
        mockLoad(overview());
        vi.mocked(turnOffSecondBrainAi).mockResolvedValue({ success: true });
        renderPage();

        userEvent.click(await screen.findByTestId("second-brain-ai-off"));
        const dialog = await screen.findByRole("dialog");
        expect(dialog).toHaveTextContent("SecondBrainAiOffConfirmBody");
        expect(turnOffSecondBrainAi).not.toHaveBeenCalled();

        // What the server answers once the overview is gone.
        mockLoad(overview({ insight: { text: null, verdict: null, generatedAt: null, stale: true } }));
        userEvent.click(within(dialog).getByTestId("second-brain-ai-off-confirm"));

        expect(await screen.findByTestId("second-brain-overview-write")).toBeInTheDocument();
        expect(turnOffSecondBrainAi).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId("second-brain-privacy-notice")).toBeInTheDocument();
        expect(screen.queryByText("You kept most of the week.")).not.toBeInTheDocument();
        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
        // Nothing left to turn off.
        expect(screen.queryByTestId("second-brain-ai-off")).not.toBeInTheDocument();
        // Turning it off must not be answered by writing a new overview.
        expect(refreshSecondBrainInsight).not.toHaveBeenCalled();
    });

    it("offers nothing to turn off while no overview exists", async () => {
        mockLoad(overview({ insight: { text: null, verdict: null, generatedAt: null, stale: true } }));
        renderPage();

        await screen.findByTestId("second-brain-email-alerts");
        expect(screen.queryByTestId("second-brain-ai-off")).not.toBeInTheDocument();
    });
});

describe("an overview the client gave up on", () => {
    const noOverview = { text: null, verdict: null, generatedAt: null, stale: true } as const;

    /**
     * The phone bug, seen from the web: the request dies before the server answers, the server
     * writes the overview anyway, and the page used to show an error until the next visit.
     */
    it("reads the page again after a failed write and shows the overview that was written anyway", async () => {
        mockLoad(overview({ insight: noOverview }));
        vi.mocked(refreshSecondBrainInsight).mockResolvedValue({ error: { message: "Request timed out after 100000ms" } });
        renderPage();

        const write = await screen.findByTestId("second-brain-overview-write");
        mockLoad(
            overview({
                insight: { text: "Written while nobody waited.", verdict: "ON_COURSE", generatedAt: "2026-12-01T09:00:00Z", stale: false },
            }),
        );
        const readsBefore = vi.mocked(getSecondBrain).mock.calls.length;
        userEvent.click(write);

        expect(await screen.findByText("Written while nobody waited.")).toBeInTheDocument();
        expect(vi.mocked(getSecondBrain).mock.calls.length).toBe(readsBefore + 1);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(screen.getByTestId("second-brain-verdict")).toHaveTextContent("SecondBrainVerdictOnCourse");
    });

    it("keeps the error when the page read finds no fresh overview", async () => {
        mockLoad(overview({ insight: noOverview }));
        vi.mocked(refreshSecondBrainInsight).mockResolvedValue({ error: { message: "The model is not answering." } });
        renderPage();

        userEvent.click(await screen.findByTestId("second-brain-overview-write"));

        expect(await screen.findByRole("alert")).toHaveTextContent("The model is not answering.");
        expect(screen.getByTestId("second-brain-overview-write")).toBeInTheDocument();
    });

    const today = { text: "Today.", verdict: "ON_COURSE", generatedAt: "2026-12-01T08:00:00Z", stale: false } as const;

    /**
     * What "fresh" alone gets wrong. Today's overview is on screen, the person asks for a new
     * one, the write fails, and the read brings the same overview back. It is fresh, and it
     * is not what was asked for, so the error stays.
     */
    it("keeps the error when a rewrite of today's overview fails and the read finds the same one", async () => {
        mockLoad(overview({ insight: today }));
        vi.mocked(refreshSecondBrainInsight).mockResolvedValue({ error: { message: "The model is not answering." } });
        renderPage();

        const rewrite = await screen.findByTestId("second-brain-overview-refresh");
        const readsBefore = vi.mocked(getSecondBrain).mock.calls.length;
        userEvent.click(rewrite);

        expect(await screen.findByRole("alert")).toHaveTextContent("The model is not answering.");
        expect(vi.mocked(getSecondBrain).mock.calls.length).toBe(readsBefore + 1);
        expect(screen.getByText("Today.")).toBeInTheDocument();
    });

    /** The same press, and this time the server did write: another moment, so it landed. */
    it("shows a rewrite of today's overview that was written anyway, told apart by when it was written", async () => {
        mockLoad(overview({ insight: today }));
        vi.mocked(refreshSecondBrainInsight).mockResolvedValue({ error: { message: "Request timed out after 100000ms" } });
        renderPage();

        const rewrite = await screen.findByTestId("second-brain-overview-refresh");
        mockLoad(overview({ insight: { ...today, text: "Today, again.", generatedAt: "2026-12-01T15:30:00Z" } }));
        userEvent.click(rewrite);

        expect(await screen.findByText("Today, again.")).toBeInTheDocument();
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    /**
     * The read right after the failure came too early and the error went up. The server
     * finished later. The next read of the page, whoever causes it, finds the overview and
     * takes the error down.
     */
    it("drops the error when a later read finds the overview the write was asked for", async () => {
        mockLoad(overview({ insight: today }));
        vi.mocked(refreshSecondBrainInsight).mockResolvedValue({ error: { message: "Request timed out after 100000ms" } });
        renderPage();

        userEvent.click(await screen.findByTestId("second-brain-overview-refresh"));
        expect(await screen.findByRole("alert")).toBeInTheDocument();

        // A read that still finds the old overview leaves the error where it is.
        const readsBefore = vi.mocked(getSecondBrain).mock.calls.length;
        act(() => refreshSecondBrain());
        await waitFor(() => expect(vi.mocked(getSecondBrain).mock.calls.length).toBe(readsBefore + 1));
        expect(await screen.findByRole("alert")).toBeInTheDocument();
        expect(screen.getByText("Today.")).toBeInTheDocument();

        mockLoad(overview({ insight: { ...today, text: "Today, again.", generatedAt: "2026-12-01T15:30:00Z" } }));
        act(() => refreshSecondBrain());

        expect(await screen.findByText("Today, again.")).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    });

    /** Yesterday's overview is still there after a failed rewrite. It is not what was asked for. */
    it("does not pass a stale overview off as the new one", async () => {
        const stale = { text: "Old read.", verdict: "ON_COURSE", generatedAt: "2026-11-01T09:00:00Z", stale: true } as const;
        mockLoad(overview({ insight: stale }));
        vi.mocked(refreshSecondBrainInsight).mockResolvedValue({ error: { message: "The model is not answering." } });
        renderPage();

        expect(await screen.findByRole("alert")).toHaveTextContent("The model is not answering.");
        expect(screen.getByText("Old read.")).toBeInTheDocument();
        expect(refreshSecondBrainInsight).toHaveBeenCalledTimes(1);
    });
});

describe("the assistant writing to memory", () => {
    /** `rememberAboutItem` ran in the chat while the page was open under it. */
    it("reads the page again, quietly, when the assistant reports the secondBrain domain", async () => {
        mockLoad(overview());
        const page = renderPage();

        await screen.findByTestId("second-brain-memory-empty");
        mockLoad(overview({ memory: memory() }));
        const readsBefore = vi.mocked(getSecondBrain).mock.calls.length;
        act(() => refreshSecondBrain());

        expect(await screen.findAllByTestId("second-brain-memory-group")).toHaveLength(2);
        expect(vi.mocked(getSecondBrain).mock.calls.length).toBe(readsBefore + 1);
        // No skeleton in between: what was on screen stays until the new read lands.
        expect(screen.queryByTestId("second-brain-skeleton")).not.toBeInTheDocument();

        // A closed page stops listening.
        page.unmount();
        const readsAfter = vi.mocked(getSecondBrain).mock.calls.length;
        refreshSecondBrain();
        expect(vi.mocked(getSecondBrain).mock.calls.length).toBe(readsAfter);
    });

    /** Nobody on the page asked for that read, so its failure is not their problem. */
    it("keeps what is on screen when that read fails", async () => {
        mockLoad(overview());
        renderPage();

        await screen.findByText("You kept most of the week.");
        vi.mocked(getSecondBrain).mockResolvedValue({ error: { message: "boom" } });
        act(() => refreshSecondBrain());

        await waitFor(() => expect(getSecondBrain).toHaveBeenCalled());
        expect(screen.getByText("You kept most of the week.")).toBeInTheDocument();
        expect(screen.queryByTestId("second-brain-error")).not.toBeInTheDocument();
    });
});
