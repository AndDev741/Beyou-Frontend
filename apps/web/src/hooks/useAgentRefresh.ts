import { useCallback } from "react";
import { useDispatch, useStore } from "react-redux";
import { useTranslation } from "react-i18next";
import { getLogger } from "@beyou/api";
import getHabits from "@beyou/api/habits/getHabits";
import getCategories from "@beyou/api/categories/getCategories";
import getTasks from "@beyou/api/tasks/getTasks";
import getGoals from "@beyou/api/goals/getGoals";
import getRoutines from "@beyou/api/routine/getRoutines";
import getTodayRoutine from "@beyou/api/routine/getTodayRoutine";
import getProfile from "@beyou/api/user/getProfile";
import { enterHabits } from "@beyou/state/habit/habitsSlice";
import { enterCategories } from "@beyou/state/category/categoriesSlice";
import { enterTasks } from "@beyou/state/task/tasksSlice";
import { enterGoals } from "@beyou/state/goal/goalsSlice";
import { enterRoutines } from "@beyou/state/routine/routinesSlice";
import { enterTodayRoutine } from "@beyou/state/routine/todayRoutineSlice";
import { listFocusMicroTasks } from "@beyou/api/focus/focusApi";
import { getMoodEntries } from "@beyou/api/mood/moodApi";
import { microTasksLoaded } from "@beyou/state/focus/focusSlice";
import {
    selectedFocusGroupId,
    addDays,
    announceCalendarChange,
    enterMoodEntries,
    refreshNotebook,
    refreshQuickNotes,
    refreshSecondBrain,
    refreshStudyCycles,
    todayInZone,
} from "@beyou/state";
import type { RootState } from "@beyou/state/rootReducer";
import { hydratePerfil } from "../services/user/hydratePerfil";
import { requestReminderResync } from "../components/calendar/reminderPreferenceBus";
import { refreshInbox } from "../components/connections/connectionsStore";

/**
 * Refetches exactly the Redux slices an agent turn changed. The write tools
 * report which domains they touched (AgentToolDomains on the backend); this
 * hook maps each domain to "refetch that slice" and runs the union once.
 *
 * ponytail: the Habits and Tasks pages still hold local state instead of
 * Redux, so refreshing those slices won't update them while open — they
 * catch up on next mount. Dashboard and other Redux readers reflect at once.
 */
export function useAgentRefresh() {
    const dispatch = useDispatch();
    // The store rather than a selector: the focus refresher needs the CURRENT selection at the
    // moment the turn ends, and a selector would bake the one from render into the callback.
    const store = useStore();
    const { t } = useTranslation();

    return useCallback(
        /** currentPage: the route the person is on when the turn ends; the notebook re-reads the page it shows. */
        async (domains: string[], currentPage?: string) => {
            const refreshers: Record<string, () => Promise<void>> = {
                habits: async () => {
                    const r = await getHabits(t);
                    if (r.success) dispatch(enterHabits(r.success));
                },
                categories: async () => {
                    const r = await getCategories(t);
                    if (r.success) dispatch(enterCategories(r.success));
                },
                tasks: async () => {
                    const r = await getTasks(t);
                    if (r.success) dispatch(enterTasks(r.success));
                },
                goals: async () => {
                    const r = await getGoals(t);
                    if (r.success) dispatch(enterGoals(r.success));
                },
                routines: async () => {
                    // A routine change also shifts today's view (schedule, items).
                    const [routines, today] = await Promise.all([getRoutines(t), getTodayRoutine(t)]);
                    if (routines.success) dispatch(enterRoutines(routines.success));
                    // success is null when there's genuinely no routine today (valid,
                    // dispatch it); undefined means the fetch failed — don't wipe the view.
                    if (today.success !== undefined) dispatch(enterTodayRoutine(today.success));
                },
                perfil: async () => {
                    const profile = await getProfile();
                    if (profile.data) hydratePerfil(dispatch, profile.data);
                },
                mood: async () => {
                    // The agent only ever writes today (logUserMood defaults to it and the
                    // server refuses the future), so re-reading the week the widget draws
                    // covers everything a screen could be showing. The page's month view
                    // re-reads on its own next mount.
                    const state = store.getState() as RootState;
                    const today = todayInZone(state.perfil.timezone);
                    const r = await getMoodEntries({ from: addDays(today, -6), to: today }, t);
                    if (r.success) dispatch(enterMoodEntries(r.success));
                },
                notebook: async () => {
                    // The board tools rename, link, reorder and add notes, so the boards, the
                    // sidebar trees and the page on screen all may have moved.
                    const state = store.getState() as RootState;
                    await refreshNotebook(dispatch, state.notebook, currentPage, t);
                },
                studyCycles: async () => {
                    // A cycle created or a session logged moves today's slice and the list, and
                    // any cycle open in full may have a block that took the minutes.
                    const state = store.getState() as RootState;
                    await refreshStudyCycles(dispatch, state.studyCycles, t);
                },
                quickNotes: async () => {
                    // A note the chat wrote shows on a board open beside it, and the archived
                    // list re-reads too when it was already open.
                    const state = store.getState() as RootState;
                    await refreshQuickNotes(dispatch, state.quickNotes, t);
                },
                secondBrain: async () => {
                    // No slice here either: the Second Brain page keeps what it read in local
                    // state. When the chat writes a profile line or a note about a habit, an
                    // open page is told to read itself again. With the page closed nobody is
                    // listening and nothing is fetched.
                    refreshSecondBrain();
                },
                approvals: async () => {
                    // The assistant queued something for the person's OK, or read the queue
                    // after one was decided. The queue and the home summary are read again
                    // together, so the tray, the cards in the chat and the count on the
                    // Assistant nav item all move at once.
                    await refreshInbox(t);
                },
                calendar: async () => {
                    // No slice to refetch: the Calendar page and the today widget each hold the
                    // range they asked for, so they are told to read it again. The reminder hub
                    // is told too, or a task the chat set for "in ten minutes" would wait for the
                    // next ten-minute poll and remind late.
                    announceCalendarChange();
                    requestReminderResync();
                },
                focus: async () => {
                    // Micro-tasks are stored per routine entry and there is no "fetch them all".
                    // What the agent can have changed AND the person can see right now is the
                    // entry they have open, so that is what is refetched; any other entry re-reads
                    // when they next arrive at it.
                    const state = store.getState() as RootState;
                    const itemGroupId = selectedFocusGroupId(
                        state.todayRoutine.routine,
                        state.focus.selectedIndex
                    );
                    if (!itemGroupId) return;
                    const r = await listFocusMicroTasks(itemGroupId, t);
                    if (r.success) dispatch(microTasksLoaded({ itemGroupId, tasks: r.success }));
                },
            };

            const unique = [...new Set(domains)];
            await Promise.all(
                unique.map((domain) => {
                    const refresher = refreshers[domain];
                    if (!refresher) {
                        // Backend may ship a new domain before the frontend maps it.
                        getLogger().error(`useAgentRefresh: unknown domain "${domain}"`);
                        return undefined;
                    }
                    return refresher();
                }).filter(Boolean),
            );
        },
        [dispatch, store, t],
    );
}
