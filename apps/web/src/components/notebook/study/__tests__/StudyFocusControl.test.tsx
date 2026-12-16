import { act, fireEvent, screen } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import rootReducer from "@beyou/state/rootReducer";
import { pomodoroSettingsChanged, pomodoroStarted } from "@beyou/state";
import { renderWithProviders } from "../../../../test/test-utils";
import StudyFocusControl from "../StudyFocusControl";

const baseState = rootReducer(undefined as never, { type: "@@INIT" } as never);
const NOW = new Date(2026, 11, 16, 10, 0, 0);
const MIN = 60_000;
const PAGE = { id: "p1", title: "Distributed Transactions" };

const makeStore = (preloaded: Partial<typeof baseState> = {}) =>
    configureStore({ reducer: rootReducer, preloadedState: { ...baseState, ...preloaded } as typeof baseState });

const running = (minutes = 25) => {
    const store = makeStore();
    store.dispatch(pomodoroStarted({ groupId: "", kind: "pomodoro", minutes, now: NOW.getTime(), date: "2026-12-16", notebookPageId: "p1" }));
    return store;
};

const render = (store = running()) => {
    renderWithProviders(<StudyFocusControl page={PAGE} />, { storeOverride: store });
    return store;
};

/** Moves the wall clock and lets the one-second tick repaint. */
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
});

afterEach(() => {
    vi.useRealTimers();
});

describe("with no cycle running", () => {
    test("offers to start one, as long as the settings say, on this page", () => {
        const store = makeStore();
        store.dispatch(pomodoroSettingsChanged({ pomodoro: 40 }));
        render(store);

        fireEvent.click(screen.getByTestId("study-focus-start"));

        expect(store.getState().focus.timer).toMatchObject({ kind: "pomodoro", durationMinutes: 40, notebookPageId: "p1" });
        expect(screen.getByTestId("study-focus-remaining")).toHaveTextContent("40:00");
    });

    test("runs it on the topic's habit when that habit is on today's routine", () => {
        const store = makeStore({
            notebook: { ...baseState.notebook, pages: { p1: { id: "p1", habit: { id: "habit-7", name: "Read" } } as never } },
            todayRoutine: { ...baseState.todayRoutine, routine: { routineSections: [{ habitGroup: [{ id: "hg-7", habitId: "habit-7" }] }] } as never },
        });
        render(store);

        fireEvent.click(screen.getByTestId("study-focus-start"));

        expect(store.getState().focus.timer?.groupId).toBe("hg-7");
    });
});

describe("while a cycle runs", () => {
    test("counts down in the header", () => {
        render();
        expect(screen.getByTestId("study-focus-remaining")).toHaveTextContent("25:00");

        advance(90_000);

        expect(screen.getByTestId("study-focus-remaining")).toHaveTextContent("23:30");
    });

    test("pauses and resumes without losing a second", () => {
        const store = render();
        advance(5 * MIN);

        fireEvent.click(screen.getByTestId("study-focus-pause"));
        advance(10 * MIN);
        expect(screen.getByTestId("study-focus-remaining")).toHaveTextContent("20:00");
        // The state, not the verb on the button beside it.
        expect(screen.getByTestId("study-focus-kind")).toHaveTextContent("FocusPaused");
        expect(store.getState().focus.timer?.pausedRemainingMs).toBe(20 * MIN);

        fireEvent.click(screen.getByTestId("study-focus-resume"));
        expect(screen.getByTestId("study-focus-remaining")).toHaveTextContent("20:00");
        expect(screen.getByTestId("study-focus-pause")).toBeInTheDocument();
    });

    test("changes the length of this cycle and keeps the time already run", () => {
        const store = render();
        advance(20 * MIN);

        fireEvent.click(screen.getByTestId("study-focus-edit"));
        fireEvent.change(screen.getByTestId("study-focus-edit-minutes"), { target: { value: "45" } });
        fireEvent.click(screen.getByTestId("study-focus-edit-save"));

        expect(store.getState().focus.timer).toMatchObject({ durationMinutes: 45, startedAt: NOW.getTime() });
        expect(screen.getByTestId("study-focus-remaining")).toHaveTextContent("25:00");
        expect(screen.queryByTestId("study-focus-edit-popover")).not.toBeInTheDocument();
        // One cycle, not the next ones.
        expect(store.getState().focus.settings.pomodoro).toBe(25);
    });

    test("refuses a length below what already ran, and says why", () => {
        const store = render();
        advance(20 * MIN);

        fireEvent.click(screen.getByTestId("study-focus-edit"));
        expect(screen.getByTestId("study-focus-edit-ran")).toHaveTextContent("FocusEditLengthRan");
        expect(screen.getByTestId("study-focus-edit-minutes")).toHaveAttribute("min", "20");
        fireEvent.change(screen.getByTestId("study-focus-edit-minutes"), { target: { value: "10" } });
        fireEvent.click(screen.getByTestId("study-focus-edit-save"));

        // The field's own validation stops it; nothing is raised behind the person's back.
        expect(store.getState().focus.timer?.durationMinutes).toBe(25);
        expect(screen.getByTestId("study-focus-edit-popover")).toBeInTheDocument();
    });

    test("set to exactly what ran, the cycle ends now and is left to PomodoroOwner to report", () => {
        const store = render();
        advance(20 * MIN);

        fireEvent.click(screen.getByTestId("study-focus-edit"));
        fireEvent.change(screen.getByTestId("study-focus-edit-minutes"), { target: { value: "20" } });
        fireEvent.click(screen.getByTestId("study-focus-edit-save"));

        expect(store.getState().focus.timer).toMatchObject({ durationMinutes: 20, endsAt: NOW.getTime() + 20 * MIN, finished: false });
    });

    test("Escape closes the editor, marked as a layer so the room does not leave on the same press", () => {
        render();
        fireEvent.click(screen.getByTestId("study-focus-edit"));
        expect(screen.getByTestId("study-focus-edit-popover")).toHaveAttribute("data-escape-layer");

        fireEvent.keyDown(window, { key: "Escape" });

        expect(screen.queryByTestId("study-focus-edit-popover")).not.toBeInTheDocument();
    });

    test("stops it with nothing kept, and offers a new one", () => {
        const store = render();

        fireEvent.click(screen.getByTestId("study-focus-stop"));

        expect(store.getState().focus.timer).toBeNull();
        expect(screen.getByTestId("study-focus-start")).toBeInTheDocument();
    });

    test("shows a cycle started somewhere else too: there is one timer in the app", () => {
        const store = makeStore();
        store.dispatch(pomodoroStarted({ groupId: "hg-1", kind: "shortBreak", minutes: 5, now: NOW.getTime(), date: "2026-12-16" }));
        render(store);

        expect(screen.getByTestId("study-focus-remaining")).toHaveTextContent("05:00");
        expect(screen.getByTestId("study-focus-kind")).toHaveTextContent("FocusCycleShortBreak");
        expect(screen.queryByTestId("study-focus-start")).not.toBeInTheDocument();
    });
});
