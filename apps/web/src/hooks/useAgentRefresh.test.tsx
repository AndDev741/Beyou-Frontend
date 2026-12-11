import { render, waitFor } from "@testing-library/react";
import { useDispatch, useStore } from "react-redux";
import { vi, type Mock, describe, test, expect, beforeEach } from "vitest";
import { useAgentRefresh } from "./useAgentRefresh";

vi.mock("react-redux", async () => ({
  ...(await vi.importActual<typeof import("react-redux")>("react-redux")),
  useDispatch: vi.fn(),
  useStore: vi.fn(),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

vi.mock("@beyou/api/habits/getHabits", () => ({ default: vi.fn() }));
vi.mock("@beyou/api/routine/getRoutines", () => ({ default: vi.fn() }));
vi.mock("@beyou/api/routine/getTodayRoutine", () => ({ default: vi.fn() }));
// Keep the logger quiet + assertable for the unknown-domain path.
const logError = vi.hoisted(() => vi.fn());
vi.mock("@beyou/api", () => ({ getLogger: () => ({ error: logError }) }));
vi.mock("@beyou/api/focus/focusApi", () => ({ listFocusMicroTasks: vi.fn() }));
vi.mock("@beyou/api/quickNote/quickNoteApi", () => ({ getQuickNotes: vi.fn(), getArchivedQuickNotes: vi.fn() }));
vi.mock("../components/calendar/reminderPreferenceBus", () => ({ requestReminderResync: vi.fn() }));
vi.mock("@beyou/api/connections/connectionsApi", () => ({ getApprovals: vi.fn(), getAgentHome: vi.fn() }));
vi.mock("@beyou/api/notebook", () => ({
  getNotebookHome: vi.fn(),
  getPage: vi.fn(),
  getBoard: vi.fn(),
  getTopicTree: vi.fn(),
  getStudyToday: vi.fn(),
  getStudyCycles: vi.fn(),
  getStudyCycle: vi.fn(),
}));

import getHabits from "@beyou/api/habits/getHabits";
import getRoutines from "@beyou/api/routine/getRoutines";
import getTodayRoutine from "@beyou/api/routine/getTodayRoutine";
import { listFocusMicroTasks } from "@beyou/api/focus/focusApi";
import { getNotebookHome, getPage, getStudyCycle, getStudyCycles, getStudyToday } from "@beyou/api/notebook";
import { getArchivedQuickNotes, getQuickNotes } from "@beyou/api/quickNote/quickNoteApi";
import { onCalendarChange, onSecondBrainRefresh } from "@beyou/state";
import { getAgentHome, getApprovals } from "@beyou/api/connections/connectionsApi";
import { getConnectionsState, resetConnectionsStore } from "../components/connections/connectionsStore";
import { requestReminderResync } from "../components/calendar/reminderPreferenceBus";

const dispatch = vi.fn();
const typesOf = () => dispatch.mock.calls.map((c) => c[0]?.type);

/**
 * A LIST routine, because it is the shortest thing `getFocusItems` accepts: one entry per item,
 * and `selectedIndex` indexes it directly.
 */
const routineWithEntries = {
    id: "r1",
    name: "Evening",
    type: "LIST",
    routineSections: [],
    items: [
        { id: "entry-a", type: "HABIT", habitId: "h1", orderIndex: 0 },
        { id: "entry-b", type: "TASK", taskId: "t1", orderIndex: 1 },
    ],
};

/** What the store holds at the moment the turn ends. */
let storeState: unknown = { todayRoutine: { routine: null }, focus: { selectedIndex: -1 } };

function run(domains: string[], currentPage?: string) {
  function Harness() {
    const refresh = useAgentRefresh();
    refresh(domains, currentPage);
    return null;
  }
  render(<Harness />);
}

beforeEach(() => {
  vi.clearAllMocks();
  (useDispatch as unknown as Mock).mockReturnValue(dispatch);
  storeState = { todayRoutine: { routine: null }, focus: { selectedIndex: -1 } };
  (useStore as unknown as Mock).mockReturnValue({ getState: () => storeState });
  (getHabits as unknown as Mock).mockResolvedValue({ success: [{ id: "h1" }] });
  (getRoutines as unknown as Mock).mockResolvedValue({ success: [{ id: "r1" }] });
  (getTodayRoutine as unknown as Mock).mockResolvedValue({ success: { id: "r1" } });
});

describe("useAgentRefresh", () => {
  /**
   * The assistant queued something for the person's OK during the turn. The queue and the home
   * summary are read again together, so the card in the chat, the tray in the assistant's panel
   * and the count on the bubble all come from the same answer.
   */
  test("approvals re-reads the queue and the home summary, into the store every reader shares", async () => {
    resetConnectionsStore();
    const waiting = { id: "ap-1", status: "PENDING" };
    (getApprovals as unknown as Mock).mockResolvedValue({ success: { pending: [waiting], recent: [] } });
    (getAgentHome as unknown as Mock).mockResolvedValue({
      success: { pendingApprovals: 1, proactive: { available: true, enabled: false, lastRunAt: null, updatesChatId: null, unread: false } },
    });

    run(["approvals"]);

    await waitFor(() => expect(getConnectionsState().approvals?.pending).toEqual([waiting]));
    expect(getApprovals).toHaveBeenCalledTimes(1);
    expect(getAgentHome).toHaveBeenCalledTimes(1);
    expect(getConnectionsState().home?.pendingApprovals).toBe(1);
    // Nothing else was asked for, so nothing else is read.
    expect(getHabits).not.toHaveBeenCalled();
    expect(logError).not.toHaveBeenCalled();
  });

  test("calendar tells the open calendar to read its range again, and the reminders to resync", async () => {
    const calendarOnScreen = vi.fn();
    const stop = onCalendarChange(calendarOnScreen);

    run(["calendar"]);

    await waitFor(() => expect(calendarOnScreen).toHaveBeenCalledTimes(1));
    // Without the resync, a task the chat set for ten minutes from now waits for the next poll.
    expect(requestReminderResync).toHaveBeenCalledTimes(1);
    stop();
  });

  test("notebook re-reads the page on screen, so an open page shows the assistant's change", async () => {
    const id = "3f1a6f1e-0000-4000-8000-000000000001";
    storeState = { notebook: { home: null, pages: { [id]: { id } }, trees: {}, boards: {} } };
    (getNotebookHome as unknown as Mock).mockResolvedValue({ success: { topics: [] } });
    (getPage as unknown as Mock).mockResolvedValue({ success: { id } });

    run(["notebook"], `/notebook/${id}`);

    await waitFor(() => expect(getPage).toHaveBeenCalledWith(id, expect.anything()));
    await waitFor(() => expect(typesOf()).toContain("notebook/enterNotebookPage"));
  });

  test("studyCycles re-reads today's slice, the list and every cycle open in full", async () => {
    storeState = { studyCycles: { today: null, list: [], byId: { c1: { id: "c1" } } } };
    (getStudyToday as unknown as Mock).mockResolvedValue({ success: { date: "2026-10-14", cycles: [] } });
    (getStudyCycles as unknown as Mock).mockResolvedValue({ success: [] });
    (getStudyCycle as unknown as Mock).mockResolvedValue({ success: { id: "c1" } });

    run(["studyCycles"]);

    await waitFor(() =>
      expect(typesOf()).toEqual(expect.arrayContaining([
        "studyCycles/enterStudyToday", "studyCycles/enterStudyCycles", "studyCycles/enterStudyCycle",
      ]))
    );
    expect(getStudyCycle).toHaveBeenCalledWith("c1", expect.any(Function));
  });

  test("quickNotes re-reads the board, and the archived list when it was open", async () => {
    storeState = { quickNotes: { active: [], archived: [], loaded: true } };
    (getQuickNotes as unknown as Mock).mockResolvedValue({ success: [{ id: "n1", z: 1, createdAt: "2026-10-17T10:00:00Z" }] });
    (getArchivedQuickNotes as unknown as Mock).mockResolvedValue({ success: [] });

    run(["quickNotes"]);

    await waitFor(() =>
      expect(typesOf()).toEqual(expect.arrayContaining([
        "quickNotes/quickNotesLoaded", "quickNotes/archivedQuickNotesLoaded",
      ]))
    );
  });

  test("quickNotes leaves the archived list alone when nobody opened it", async () => {
    storeState = { quickNotes: { active: [], archived: null, loaded: true } };
    (getQuickNotes as unknown as Mock).mockResolvedValue({ success: [] });

    run(["quickNotes"]);

    await waitFor(() => expect(typesOf()).toContain("quickNotes/quickNotesLoaded"));
    expect(getArchivedQuickNotes).not.toHaveBeenCalled();
  });

  test("maps a domain to its slice refetch", async () => {
    run(["habits"]);
    await waitFor(() => expect(getHabits).toHaveBeenCalled());
    await waitFor(() => expect(typesOf()).toContain("habits/enterHabits"));
  });

  test("routines also refreshes today's view", async () => {
    run(["routines"]);
    await waitFor(() => expect(getTodayRoutine).toHaveBeenCalled());
    await waitFor(() => {
      expect(typesOf()).toContain("routines/enterRoutines");
      expect(typesOf()).toContain("todayRoutine/enterTodayRoutine");
    });
  });

  // Regression for #6: a failed getTodayRoutine (success === undefined) must NOT
  // wipe the routine view.
  test("does not dispatch today's routine when the fetch failed", async () => {
    (getTodayRoutine as unknown as Mock).mockResolvedValue({ error: { message: "boom" } });
    run(["routines"]);
    await waitFor(() => expect(getTodayRoutine).toHaveBeenCalled());
    await waitFor(() => expect(typesOf()).toContain("routines/enterRoutines"));
    expect(typesOf()).not.toContain("todayRoutine/enterTodayRoutine");
  });

  test("null today's routine (genuinely none) is still dispatched", async () => {
    (getTodayRoutine as unknown as Mock).mockResolvedValue({ success: null });
    run(["routines"]);
    await waitFor(() => expect(typesOf()).toContain("todayRoutine/enterTodayRoutine"));
  });

  test("an unknown domain is ignored without throwing", async () => {
    run(["not-a-slice"]);
    await waitFor(() => expect(dispatch).not.toHaveBeenCalled());
    expect(logError).toHaveBeenCalledWith(expect.stringContaining("not-a-slice"));
  });

  /**
   * `rememberAboutUser` and `rememberAboutItem` report this domain. The Second Brain page keeps
   * what it read in local state, so there is no slice to refetch: an open page is told to read
   * itself again. Before the domain was mapped it landed in the unknown branch and was logged
   * as an error on every turn that wrote to memory.
   */
  test("secondBrain tells an open Second Brain page to read itself again", async () => {
    const pageOnScreen = vi.fn();
    const stop = onSecondBrainRefresh(pageOnScreen);

    run(["secondBrain"]);

    await waitFor(() => expect(pageOnScreen).toHaveBeenCalledTimes(1));
    expect(logError).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
    stop();
  });

  test("secondBrain with no page open fetches nothing and fails nothing", async () => {
    run(["secondBrain", "habits"]);

    await waitFor(() => expect(getHabits).toHaveBeenCalled());
    expect(logError).not.toHaveBeenCalled();
  });

    /**
     * Micro-tasks live per routine entry and there is no endpoint that returns them all, so the
     * refresh can only reach the entry the person has open. That is also the only one on screen.
     */
    test("focus refetches the micro-tasks of the entry the user has open", async () => {
        storeState = { todayRoutine: { routine: routineWithEntries }, focus: { selectedIndex: 1 } };
        (listFocusMicroTasks as unknown as Mock).mockResolvedValue({ success: [{ id: "m1" }] });

        run(["focus"]);

        await waitFor(() =>
            expect(listFocusMicroTasks).toHaveBeenCalledWith("entry-b", expect.anything())
        );
        await waitFor(() => expect(typesOf()).toContain("focus/microTasksLoaded"));
    });

    test("focus does nothing when no entry is selected", async () => {
        run(["focus"]);

        await waitFor(() => expect(listFocusMicroTasks).not.toHaveBeenCalled());
        expect(typesOf()).not.toContain("focus/microTasksLoaded");
    });
});
