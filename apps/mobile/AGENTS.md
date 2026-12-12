# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v56.0.0/ before writing any code.

## Dual-React setup — do not run `npm dedupe`

This workspace intentionally ships two React versions side-by-side:

- **`apps/mobile`** — React 19.2.3 + react-native 0.85.3 (Expo SDK 56 requirement)
- **root / `apps/web`** — React 18.3.1

The root `package.json` carries an `overrides` block that pins `@beyou/mobile`'s `react`
and `react-native` to their required versions so npm never hoists them out of
`apps/mobile/node_modules`:

```json
"overrides": {
  "@beyou/mobile": {
    "react": "19.2.3",
    "react-native": "0.85.3"
  }
}
```

In `metro.config.js`, `nodeModulesPaths` lists `apps/mobile/node_modules` first, and
`resolver.extraNodeModules` explicitly pins `react` + `react-native` to the mobile copy —
so the bundler always resolves React 19 from `apps/mobile/node_modules`, not the root.

> **Do NOT set `disableHierarchicalLookup: true`.** It was tried and broke the bundle:
> Expo installs some transitive deps nested (e.g. `expo` → `expo-asset` under
> `apps/mobile/node_modules/expo/node_modules/`), and disabling hierarchical lookup makes
> Metro unable to resolve them. Hierarchical lookup must stay ENABLED; the `extraNodeModules`
> pin above is what guarantees the single React, not the lookup flag.

The notebook editor is a DOM component (`src/notebook/editor/NotebookEditorDom.tsx`, `'use dom'`),
which Metro bundles for the web platform. Its BlockNote and Mantine are hoisted to the root next to
React 18, and `extraNodeModules` is only a fallback, so `react` and `react-dom` are also in the
`SINGLETONS` redirect in `metro.config.js`. Without it the web view runs react-dom 19 with
BlockNote's hooks on React 18. A production export should hold only `"19.2.3"` in `www.bundle`.

Running `npm dedupe` would collapse the two React installs into one and break the mobile
bundler at runtime. Do not run it. If you must tidy the lock file, run
`npm install --prefer-dedupe` and immediately verify with:

```bash
cat apps/mobile/node_modules/react/package.json | grep '"version"'   # must be 19.x
cat node_modules/react/package.json | grep '"version"'               # must be 18.x
```

## NativeWind v4 — metro config WRAPS, it does not replace

`metro.config.js` ends with `module.exports = withNativeWind(config, { input: './global.css' })`.
The monorepo `config` (watchFolders, `nodeModulesPaths`, `extraNodeModules` React pin) is built
first and PASSED INTO `withNativeWind`. Keep that order — if you regenerate metro config, re-apply
the wrap around the existing monorepo config, don't overwrite it. `babel.config.js` uses
`['babel-preset-expo', { jsxImportSource: 'nativewind' }]` + the `nativewind/babel` preset. Theme
colors are CSS variables set at runtime by `src/theme/ThemeProvider.tsx` (`vars()` from nativewind);
never hardcode hex — use the Tailwind tokens (`bg-background`, `text-primary`, …) wired in
`tailwind.config.js`.

## Expo Router — test files must NOT live under `app/`

Expo Router builds its route table via `require.context('./app')`, which has no `.test.tsx`
exclusion. A test colocated in `app/` is (a) treated as a route and (b) pulled into the production
bundle — `npx expo export` then fails resolving test-only deps. **Put route tests in `__tests__/`**
(see `__tests__/_layout.test.tsx`, `login.test.tsx`, `register.test.tsx`). Always run
`npx expo export --platform android` as part of verification — `npm test` passing does NOT catch a
broken production bundle.

## Jest — act environment + async-thunk tests

`jest.setup.js` sets `globalThis.IS_REACT_ACT_ENVIRONMENT = true` (wired via `setupFilesAfterEnv`).
For any test that dispatches an async redux thunk on a user event, wrap the interaction in
`await act(async () => { fireEvent...; })` so the thunk's trailing re-render settles inside that act
scope — otherwise it leaks into the next test and corrupts its render ("overlapping act() calls").
Use a fresh store per test (`makeStore()` from `src/store.ts`); Redux state is not reset between
Jest cases. `@expo/vector-icons` is mocked globally in `__mocks__/@expo/vector-icons.js` (the real
package pulls `expo-asset`, an Expo-nested transitive dep jest can't resolve).

Tests that import `expo-router` directly (`useRouter`, `Stack`, …) must `jest.mock('expo-router', …)`
— the real module is ESM that fails to parse under jest. Tests that mount `react-native-toast-message`
must stub it (its Animated loop leaves active timers); see `_layout.test.tsx`.

## Jest — react-native-reanimated mock (hand-rolled)

`react-native-reanimated` v4 throws at import under jest — *"Native part of Worklets doesn't seem to
be initialized"* — because `react-native-worklets`' native module isn't present. Its bundled
`react-native-reanimated/mock` does NOT help: it re-imports the real index, re-triggering worklets
init. So `jest.setup.js` registers a **self-contained** `jest.mock('react-native-reanimated', …)` that
requires nothing real — passthrough `Animated.View`/`Text`, `useSharedValue`/`useAnimatedStyle`/
`withTiming`/`withSpring`/`useReducedMotion` no-ops, an `Easing` Proxy, and chainable entering presets
(`FadeInDown`…). NativeWind only uses reanimated lazily for static `className` styling, so this does
not affect the other tests. `npx expo export` uses the REAL reanimated, so always run it to validate
the production bundle. The reanimated babel plugin must stay LAST in `babel.config.js`.

## Modals are separate native windows — toasts go INSIDE them

RN's `Modal` is not an overlay in our view tree. Android opens a native Dialog with its own
Window; iOS presents a separate view controller. Either sits above the whole root view at the
OS level, so the root layout's `<Toast />` cannot paint over it and no amount of `zIndex` or
`elevation` changes that — those only order siblings within one window.

So **every component rendering a `<Modal>` also renders `<ModalToastHost />`** (from
`src/ui/BeyouToast.tsx`) as a direct child of that Modal. `react-native-toast-message` keeps a
STACK of refs and resolves `Toast.show` to the last one mounted, so the innermost open modal
wins and unmounting hands control back down on its own. `ModalToastHost.test.tsx` enforces the
rule by scanning source, so a new modal fails the suite rather than shipping mute.

Two things that are easy to get wrong:

- **The failure is asymmetric, so "it works" is misleading.** Success paths notify and then
  `onClose()`, so the modal tears down and the toast surfaces anyway; error paths `return`
  early and keep the modal open. Only errors visibly vanish, which is how this survived a long
  time. Do not conclude toasts work from watching a save succeed.
- **A modal closing under a live toast must hand it down, not take it away.** `ModalToastHost`
  replays a still-running toast on unmount (with the time it had LEFT, not a fresh four
  seconds). Without that, adding the host would have traded invisible error toasts for
  invisible success ones. `notify` records what is on screen; the toast's own `onHide` clears it.

`react-native-toast-message` is globally stubbed in `jest.setup.js` — its Animated loop leaves
timers that never settle under jest + React 19 async `act()`, and a host now mounts in most of
the UI. Tests that need to observe a notification mock `src/notify`; a test that needs to SEE a
host overrides the global stub with one that renders a marker.

## …but taps still follow the React tree

The opposite holds for touches. A `BottomSheet` is its own native window, yet the JS responder
walks React's component tree, so a sheet rendered inside a `ScrollView` answers to that
ScrollView's `keyboardShouldPersistTaps`. The default, `"never"`, spends the first tap on a
sheet's button closing the keyboard, and the person has to tap Save twice. Give any ScrollView
that renders a sheet with inputs `keyboardShouldPersistTaps="handled"` (the notebook page screen
and the study room's Sources tab do), or render the sheet outside it. Jest cannot catch this:
`fireEvent.press` skips the responder, so check it on a device with the keyboard open.

On the emulator, `adb shell input text` inside a sheet sends hardware key events, and two `r`s
within 200ms trigger the dev client's reload. Type text with an `r` in it in pieces.

## Dashboard (Phase 3)

The dashboard reuses the shared `@beyou/*` data layer end-to-end: slices wired in `src/store.ts`,
loaded by `src/dashboard/useDashboardData.ts`, check-in via `src/dashboard/useRoutineCheckin.ts` →
`@beyou/state` `applyRefreshUi` (the gamification brain, shared with web). UI lives in
`src/ui/dashboard/` (ProfileHeader, RoutineDay/RoutineItem, Shortcuts, XpFloat, CelebrationOverlay,
RoutineCompleteSummary). Section screens (categories/habits/…) are `ComingSoon` stubs;
logout lives on the configuration stub.

## Icons (Phase 4 — shared `@beyou/icons` + Lucide)

Icons resolve through the platform-neutral `@beyou/icons` package: `resolveIcon(id)` →
`{ lucide:name | emoji:char | fallback }` (ids: `lucide:<kebab>`, `emoji:<short_name>`, raw emoji
char; legacy react-icons `ri:*` → fallback). Render saved icons with `src/ui/BeyouIcon.tsx`:
emoji → `<Text>` char; lucide → `lucide-react-native` PascalCase component (kebab→Pascal via
`import * as`); fallback → nothing (unless `showFallback`). `lucide-react-native` is mocked in
`jest.setup.js` (a Proxy of no-op components) — it ships ~1754 icon modules; don't transform it in
jest, and `expo export` validates it bundles for real. Web uses `lucide-react`'s `DynamicIcon`
(code-split); the registry/search/picker live in `@beyou/icons` (data) + each app's `BeyouIcon`
(render). Data is generated: `packages/icons/scripts/generate-data.mjs` (lucide names + slim emoji
char map).

## Configuration + widgets (Phase 5)

Settings live at `app/(app)/configuration.tsx` as `ConfigSection`s (`src/ui/config/`): Profile
(rhf + shared `profileSchema`, photo via URL modal), Appearance (`ThemeSelector` + persist),
Preferences (Language, `Constance`, `RoutineSettings`, Briefing, Tutorial, the engagement-mail `NotificationSection`, the calendar's `ReminderSection` with the reminder-mail switch and default time, and the privacy policy), and Dashboard (`WidgetsSection` picker). Every
control persists via `editUser` (`@beyou/api/user/editUser`) + a `perfilSlice` action + `notify`;
`constanceConfiguration` is editUser-only (no slice field). Saved theme/language apply on boot via
`src/theme/ThemeSync.tsx` / `src/i18n/LanguageSync.tsx` (in `_layout`, keyed on the saved value so a
live pick isn't overridden). NativeWind `mt-*` didn't reliably apply to the config section divider —
use an inline `style` margin there.

Dashboard widgets (`src/ui/widgets/`): `WIDGET_IDS`/`BIG_WIDGETS` come from `@beyou/state`.
`DashboardWidgets` renders `perfil.widgetsIdsInUse` (full-width stack; empty → CTA to config). Every id
in `WIDGET_IDS` (ten, `calendarToday` the newest) has a mobile widget, enforced by the exhaustive
`Record<WidgetId, …>` map; charts are hand-drawn with `react-native-svg` (`CategoryBalanceWidget` radar,
`DailyProgressWidget` ring; the area widgets and `CategoryCard` draw the week of XP with the View-based `src/ui/XpSparkline.tsx`, fed by `src/ui/useXpHistory.ts`) — NOT chart.js. The picker (`config/WidgetsSection`) is
add/remove + ↑↓ reorder (no drag-drop) → `editUser({widgetsId})`.

## Icon picker + Habits (Phase 6)

Icon picker (`src/ui/icons/`): `IconPicker` is a bottom-sheet `Modal` mirroring the web `iconsBox`
(search + All/Recents/Icons/Emoji tabs + a `FlatList` grid of `BeyouIcon` tiles); it `searchIcons`
from `@beyou/icons` and emits the canonical id (`normalizeIconId`) on select. It **early-returns null
when `!visible`** — RN `Modal` renders children regardless of `visible` under jest, so the gate keeps
closed-picker tests deterministic and skips mounting the grid. `IconPickerField` is the labeled form
field. Recents use `iconRecents.ts` = an **in-memory sync** adapter for `createIconRecents` (the shared
storage interface is sync; AsyncStorage is async → recents are session-scoped for v1).

Habits (`app/(app)/habits.tsx` + `src/ui/habits/`): real CRUD on the shared `@beyou/api/habits` +
`@beyou/state/habit` + `@beyou/validation` habit schemas. The screen self-fetches habits + categories
(direct nav needs it; the dashboard also loads them) and refetches after every mutation via an
`onSaved` callback. `HabitForm` is a full-screen modal (rhf + `habitCreate/EditSchema`); the schema
field is `difficulty` (correct) but the wire field is `dificulty` (keep the typo) — the api fns take
positional args so just pass the value. Importance/Difficulty are 1–5 segments; experience (create
only) maps 0/1/2 → BEGINNER/INTERMEDIARY/ADVANCED via the api's `experienceToEnum`. Delete confirms
with the **native `Alert.alert`** (no custom modal). Create/edit return `{success?|error?|validation?}`
→ `getFriendlyErrorMessage` + `notify`. Inline category-create is deferred (pick existing only).

**Jest act note (reinforced):** ANY `fireEvent` that toggles component/provider state must be wrapped
in `await act(async () => …)` — even on a *controlled* component (the `BeyouThemeProvider` settle
leaks otherwise), or the unwrapped update corrupts the NEXT test in the file ("overlapping act()").

## Routines (Phase 7)

Routines CRUD lives on one screen and a builder modal (the detail route `app/(app)/routines/[id].tsx` was removed during Task 6/7 polish — it does not exist):

- **`app/(app)/routines.tsx`** — list screen; self-fetches routines + habits + tasks into the store; the `+` create button (testID `create-routine`) opens `RoutineBuilder mode="create"`; `onSaved={load}` refetches everything.
- **`src/ui/routines/RoutineBuilder.tsx`** — full-page `Modal` slide; manages a working-copy of the routine (deep-cloned from prop on open); `routineFormSchema` validates name+sections before submit; calls `createRoutine`/`editRoutine`; `onSaved()` is called after success, `onClose()` dismisses.
- **`src/ui/routines/SectionSheet.tsx`** — bottom sheet for add/edit a section (name + time via `TimeField`).
- **`src/ui/routines/ItemPickerSheet.tsx`** — bottom sheet to assign habits + tasks to a section.
- **`src/ui/routines/SectionCard.tsx`** — row card for a section inside the builder (edit / assign / move / remove).
- **`src/ui/routines/TimeField.tsx`** — native `DateTimePicker` in time mode; exports `toHHmm`/`hhmmToDate`.

## Routines schedule/snapshot/AI (Phase 7 Group C)

**Schedule** — `src/ui/routines/ScheduleSheet.tsx` is a bottom sheet opened from the list screen
(`app/(app)/routines.tsx`) via a `Pressable` (testID `schedule-routine`). It renders
day-of-week checkboxes (`DAYS` exported from `src/ui/routines/ScheduleIndicator.tsx`) and calls
`createSchedule(days, routineId, t)` (default export of `@beyou/api/schedule/createSchedule`) or
`editSchedule(scheduleId, days, routineId, t)` (default export of `@beyou/api/schedule/editSchedule`).
The save button carries testID `schedule-save`. On success it refetches schedules and notifies.
A conflict hint is computed **client-side**: the detail screen fetches all schedules via `getSchedules`
and passes the other-routine list as `otherSchedules` to `ScheduleSheet`, which derives a `blockedBy`
map (day → routine name) locally — there is no `SCHEDULE_CONFLICT` backend error key.

**Snapshot history** — The routines list screen (`app/(app)/routines.tsx`) shows past-day snapshots when the user picks a past chip in `RoutinesOverview`. `RoutinesOverview` fetches `getSnapshotsForDay(date, t)` — ONE call returning all of the day's snapshots (`GET /routine/snapshot?date=`), not one-per-routine. Each `Snapshot` now carries its own `routineId`, so it builds a `{ snapshot, routineId }[]` pair array from `s.routineId` and renders a `SnapshotWithCheckin` wrapper per pair (defined in `RoutinesOverview.tsx`) that calls `useSnapshotCheckin(routineId)` with the correct routine id. (The per-routine month-dates fetch for the calendar dots is still a `Promise.all` over routines — separate endpoint, not yet batched.) The per-routine `SnapshotHistory.tsx` detail component and its test were removed (orphans after the detail route was cut in Task 6). `SnapshotCard` is pure presentation; `useSnapshotCheckin` calls `checkSnapshotItem`/`skipSnapshotItem`, pipes the `RefreshUiDTO` through `applyRefreshUi`, and dispatches `enterSnapshot` to re-sync display state.

## Tutorial / onboarding (Phase 8)

**Phase state + persistence + boot gate**

Tutorial phase lives in a MOBILE-LOCAL Redux slice `src/tutorial/tutorialSlice.ts` (NOT `@beyou/state`).
State is exactly `{ phase: TutorialPhase | null }` — only `phase`, no `stepIndex` or `completed` fields.
`TutorialPhase = 'intro' | 'dashboard' | 'categories' | 'habits' | 'routines' | 'config' | 'done'`.
Actions: `setPhase`, `clearPhase`. Per-screen step index is LOCAL `useState` inside each hook (not in
the slice). Completion is `perfil.isTutorialCompleted` (the shared `@beyou/state` perfilSlice),
persisted via `editUser`.

Phase is persisted to expo-secure-store by `src/lib/tutorialStore.ts` (its own key
`beyou.tutorial.phase` — SEPARATE from the auth refresh-token store in `src/auth/secureStore.ts`).
`TutorialSync` (`src/tutorial/TutorialSync.tsx`, mounted in `_layout`) hydrates the saved phase on
boot, persists on change, and gates the start: when `isTutorialCompleted === false` and
`phase === null` it sets `phase = 'intro'`. Mirrors the `ViewFiltersSync` pattern.

**Target registry + measure**

`TutorialProvider` (`src/tutorial/TutorialProvider.tsx`) holds a `Map<id, RefObject<View>>`.
`useTutorialTarget(id)` (`src/tutorial/useTutorialTarget.ts`) returns a ref to attach to the target
`View`; the overlay measures it with `measureInWindow`. Never call `useTutorialTarget` inside a
`.map()` — pass a `viewRef` prop into the row component (CategoryCard/HabitCard/RoutineCard do this
for the first item).

**SpotlightOverlay**

`SpotlightOverlay` (`src/ui/tutorial/SpotlightOverlay.tsx`) is an **in-tree absolute-fill `View`**
(NOT a Modal) so `pointerEvents="box-none"` lets taps in the hole pass through to the real UI
(Model A). A Modal is a separate window and would
swallow those taps (that broke "create category"), and it cannot draw over other Modals (builder /
sheets), so those steps are avoided instead (see routines). The dimmer is **4 plain `View`s** framing
the measured target rect (rgba(0,0,0,0.6) scrim + transparent hole) — NOT SVG — plus a highlight ring.
The target `y` is shifted by the top safe-area inset (`SafeAreaInsetsContext`) because `measureInWindow`
reports y below the status bar while the overlay is anchored at the physical top. It re-measures on an
interval guarded by a rect-equality check (returns the prev reference when unchanged — no render loop).
The tooltip's primary Next auto-sizes (matches config Save buttons), is `disabled` until a step's data
condition flips (showing a `disabledHintKey` hint), and the ScrollView content is keyed by step to
avoid Android content-retain ghosting.

**Overlay slot — the overlay is mounted by the LAYOUT, not by the screens**

Every rect the overlay draws with is window-absolute (`measureInWindow`), so it is only correct while
it spans the window. Once `BottomNav` moved into `app/(app)/_layout.tsx`, a screen no longer does —
it ends where the bar begins — and `nav-categories` (dashboard step 2) lives *inside* the bar. So
`src/tutorial/TutorialOverlaySlot.tsx` exports `TutorialOverlayHost` (wraps the layout's children and
renders the overlay after them: full-window space, painted over the bar) and `useSpotlightSlot(ctrl)`,
which each screen calls with its own tutorial hook's return value instead of rendering
`<SpotlightOverlay/>` itself. The layout must NOT call the five hooks directly — each owns
screen-specific behaviour (e.g. `useRoutinesTutorial` auto-advances once a routine exists) and would
fire effects for unmounted screens. Ownership is last-writer-wins with owner-scoped clears, so the
outgoing screen's cleanup cannot wipe an overlay the incoming screen already published; content-equal
republishes are no-ops (`useRoutinesTutorial` rebuilds its `steps` array every render). Because the
host's `children` element is stable, publishing re-renders only the overlay, never the screens.

**Per-screen hooks**

Each returns `{ active, steps, stepIndex, next, prev, skip }` (all five screen hooks share this shape).
`active` gates on `phase`. `next()` is an EVENT HANDLER:
`if (stepIndex < steps.length - 1) setStepIndex(stepIndex + 1); else { dispatch(setPhase(nextPhase)); router.push(nextRoute); }`.
It is NOT a `setStepIndex` updater side-effect and NOT called from `useEffect` (that pattern was
rejected in review for a same-value-setState bail-out). `skip` calls `completeTutorial`. There are
NO `advanceStep`/`decrementStep`/`skipTutorial`/`resetTutorial` actions — only `setPhase`/`clearPhase`
plus local step state. `completeTutorial` (`src/tutorial/completeTutorial.ts`):
`editUser({ isTutorialCompleted: true })` + `tutorialCompletedEnter(true)` + `setPhase(null)` +
`saveTutorialPhase(null)`.

**Routines flow (only on-screen controls)**

Because the in-tree overlay View can't draw over the builder/schedule Modals, only the two on-screen
controls are spotlit: the **+** button (`routine-add`, copy guides the whole builder flow) and the
**schedule** button (`routine-schedule`). The builder + schedule sheet guide themselves. The hook
auto-advances past `add` once `hasRoutines` (the Next button is hidden while the builder Modal is open);
the `add` step's Next stays disabled until then. Finishing hops to `config`.

**Config walkthrough + finale**

`useConfigTutorial` is a step-driven walkthrough (`configSteps`) — one spotlight per settings section
(`config-profile/appearance/preferences/dashboard/tutorial`), reusing each section's own title/desc
i18n. `ConfigSection` takes a `viewRef` (spotlight target) + `onLayout` (records its y); the config
screen auto-scrolls each section into view as its step activates. Finishing sets `phase='done'` and
`router.replace('/')` back to the dashboard, which renders `TutorialFinale` (`src/ui/tutorial/`) — an
in-tree View (not a Modal) whose copy depends on `!!s.todayRoutine.routine` (scheduled-today message
vs "create an awesome life"); its button calls `completeTutorial`.

**Replay**

`TutorialSection` (`src/ui/config/TutorialSection.tsx`) renders in its OWN `ConfigSection` (title
`Tutorial`) on the configuration screen. Its Replay button dispatches `setPhase('intro')` +
`tutorialCompletedEnter(false)` + `saveTutorialPhase('intro')` + `editUser({ isTutorialCompleted: false })`,
then `router.replace('/')` so the intro starts on the dashboard.

## AI onboarding wizard (Phase 8b)

Tutorial phase `'ai'` (fork screen after the intro cards) mounts `src/ui/aiOnboarding/AiOnboardingWizard.tsx`
on the dashboard (`app/(app)/index.tsx`): categories → habitsTasks → routine → goals → summary. Steps live in
`src/ui/aiOnboarding/` (CategoriesStep, HabitsTasksStep, RoutineStep, GoalsStep, SummaryStep, SuggestionCard,
BusyOverlay). Suggestions come from `@beyou/api/onboarding/fetchOnboardingSuggestions`; entities are created
FOR REAL at each step via the shared helpers in `@beyou/state/onboarding/createFromSuggestions`. Progress
(step + created refs) persists to SecureStore key `beyou.aiOnboarding.progress` (`src/lib/aiOnboardingStore.ts`)
so a restart resumes instead of duplicating; every exit (finish/tour/fallback) clears it and calls `onClosed`
so the dashboard reloads. The agent FAB (`src/ui/agent/AgentWidget.tsx`) hides until `perfil.isTutorialCompleted`.

## Study cycle (ciclo de estudos)

Contract: `docs/superpowers/plans/2026-10-11-study-cycle.md` in the workspace root. The shapes, API
calls, the `studyCycles` slice, `refreshStudyCycles` and the block wording (`blockTitle`,
`blockFigure`, `creditTarget`, `formatStudyMinutes`…) are shared in `@beyou/*`; the phone only adds
screens and a few local helpers in `src/notebook/cycles/cycleText.ts` (the line under a block, the
page a block studies on, calendar arithmetic).

A subject is any notebook page, a root topic or a page under one (contract section 10). The picker
options, why one is closed, a subject's own pages and "Root › Subject" come from
`@beyou/state` `studyCycleSubjects`, shared with the web; `useNotebookTrees` / `useSubjectPages`
in `useCycleData.ts` read every root's tree to find a subject in. A nested subject's root shows as a
small muted prefix inside the title's `<Text>` (`RootPrefix`).

- **Notebook home**: `StudyTodayCard` on top (today's slice per cycle, clock times, "Focus 25" and
  "Open" on each cycle's first open block, the no-cycle invitation, the resting line) and the
  `LogSessionSheet`. "Focus 25" goes through `useStudyFocus` → the notebook's own `useNotebookFocus`
  on the concept, else the block's page, else the topic, with the topic's habit when the notebook
  knows it.
- **Full screens outside `(app)`**: `app/notebook-cycles.tsx` (tabs, lap, blocks, week, laps;
  `BlockSheet` PATCHes one block, "Reorder" PUTs the whole order, archive behind `Alert.alert`),
  `app/notebook-cycle-edit.tsx` (the calculator: `POST /cycles/plan` 300 ms after the last change, an
  answer older than the latest request is dropped) and `app/notebook-cycle-history.tsx`.
- **Refresh**: `PomodoroOwner` re-reads the cycles after recording a pomodoro filed against a page;
  `useAgentRefresh` maps the assistant's `studyCycles` domain to `refreshStudyCycles`; every write on
  these screens does the same.
- **Widget**: `src/ui/widgets/StudyTodayWidget.tsx` (self-fetching). It joins `DashboardWidgets`'
  map and `config/WidgetsSection` (label `StudyCycleMobileWidgetTitle`) under the id `studyToday`
  once that id is in `@beyou/state` `WIDGET_IDS`.
- **Tests** share sample data and a recording fake server in `__tests__/fixtures/studyCycle.ts`;
  jest skips that folder (`testPathIgnorePatterns`).

## Second Brain

The screen is `app/(app)/second-brain.tsx`, the phone twin of the web's `/second-brain`. Its
blocks live in `src/secondBrain/` (Overview, Drift, WeeklyReview, Patterns, Questions, Goals,
Routine, Areas, Profile, OldNote, Memory, Sources), each wrapped in the local `Block`. One
column, in that order, which is the order the web page takes below its two-column width.

- **A call that waits on a model passes a timeout.** `nativeHttpClient` gives up on any request
  after 20 seconds (`DEFAULT_TIMEOUT_MS` in `src/lib/nativeHttpClient.ts`) unless the call
  passes `{ timeout }`. The server takes up to 90 seconds over an overview, so with the default
  the phone showed an error for an overview that was written anyway. The limits are constants
  in `packages/api/src/secondBrain/secondBrainApi.ts`: `SECOND_BRAIN_INSIGHT_TIMEOUT_MS`
  (100 s) and `SECOND_BRAIN_ANSWER_TIMEOUT_MS`, `SECOND_BRAIN_REFILL_TIMEOUT_MS`,
  `SECOND_BRAIN_REVIEW_TIMEOUT_MS` (60 s each). A new call that can end in a model call gets a
  constant there, passes it (a POST with no body spells the body out as `undefined` so the
  config still rides along) and joins the table in `src/lib/nativeHttpClient.test.ts`, which
  sends each one through the real client and holds it past the default.
- **A failed overview write is checked before it is believed.** The request can die while the
  server finishes: the connection drops, the app goes to the background. `writeInsight` reads
  the page again with the placeholder still up and shows no error when the overview landed
  (`overviewLanded` in `useSecondBrain.ts`). Landed means fresh AND written at another moment
  than the overview that was on screen, because after a failed rewrite of today's overview the
  old one is fresh too. While an error is showing, `failedWrite` lets any later read (coming
  back to the screen, the timer) drop it once the overview turns up.
  `__tests__/second-brain-overview-recovery.test.tsx` runs the report through the real client.
- **One read for the page.** `useSecondBrain` (screen-local state, not a slice) loads
  everything with `GET /second-brain` and applies each write's answer in place. A write that
  moves other blocks (a source switch, an answer that left notes on things) reads the page
  again quietly, and a read overtaken by a write reads again rather than putting old data
  back. Coming back to the screen counts as a visit (`useAutoRefresh`); the timer does not.
- **The rules are shared.** Labels, origins, the deleted-thing tag, the group heading, which
  answers go to the assistant, when to refill, and the memory updates after an edit or a
  delete are in `@beyou/state` `secondBrain/secondBrainRules.ts`, tested once with vitest.
  Do not compute any of them in the screen: the web reads the same functions.
- **Memory.** Notes about habits, goals, routines and categories arrive grouped on the server
  (`overview.memory`); the screen never regroups them. A note is edited in place and deleted
  at once, like a profile line. The old hidden note (`overview.oldNote`) shows only while it
  has lines; "delete all" asks first with `Alert.alert`, as clearing every conversation does.
  Each line goes back to the server exactly as it came, since the server finds it by its text.
- **The weekly review.** The page read carries the newest review and `reviewDue`. When one is
  due the hook asks the server to write it (`POST /second-brain/reviews/write`), once per
  visit: the server keeps saying "due" for a week whose paragraph keeps failing, and every
  quiet read hears it. It does not wait on the AI, since the numbers come with or without a
  model. A failure is not shown. A review on screen is reported as seen once
  (`markReviewSeen`, also for an earlier week paged to), and the id is forgotten again when
  that call fails. Earlier weeks are fetched on the first press of "earlier week" and never
  before. Only the newest review takes an intention; an older one shows what was kept.
- **Three automatic calls per visit at most**: the question refill, the rewrite of a stale
  overview and the review write, each behind its own ref in `useSecondBrain`. A visit is the
  mount, coming back to the screen or to the app, and the day turning over. The refresh timer
  is not one, and neither is the assistant's nudge below.
- **Drift and patterns** are computed by the server on every read. `DriftBlock` is not drawn
  at all with nothing drifting. Every sentence, and the draft each row hands to the assistant,
  comes from `@beyou/state` (`secondBrainDriftMessage`, `secondBrainPatternDraft` and their
  siblings) as a key and its params; a rule that returns null means "skip this row". A `DRIFT`
  question is offered to the assistant after its answer through the shared `canActOnAnswer`.
- **`Bars`** draws the seven days and the eight weeks with plain Views and theme classes, no
  chart library and no hex. Each column is one accessible element whose label is the sentence
  for that bar, since a height says nothing to a screen reader. A slot with nothing to measure
  is a dashed outline, which is not the same as a bar at zero.
- **Sources block.** Under the six source switches sits the email switch. It is the
  notification preference `secondBrainEmail`, saved with `updateNotificationPreferences`, and
  the settings screen (`src/ui/config/NotificationSection.tsx`) writes the same field. "Turn
  the AI off" shows only while an overview exists and asks first in `AiOffDialog`, the app's
  own modal (it hosts `ModalToastHost` like every modal here). The page is read again after.
- **The assistant writing under the chat.** `useAgentRefresh` maps the `secondBrain` domain to
  `refreshSecondBrain()` from `@beyou/state`, and an open screen reads itself again without a
  spinner or a toast. It listens through `onSecondBrainRefresh` and stops when it unmounts.
- **Daily briefing.** `src/ui/briefing/BriefingSecondBrain.tsx` shows an unread review and the
  drift lines inside `DailyBriefingSheet`, and renders nothing when the briefing carries
  neither. Its button calls the sheet's `onOpenSecondBrain`; the dashboard closes the sheet
  first (that is what records the briefing as seen) and then pushes `/second-brain`.

## Outside apps (Google, approvals, the assistant's own pass)

Contract: `docs/plans/2026-12-10-001-feat-agent-connections-plan.md` in the workspace root. The
types and the calls are shared (`@beyou/types/connections/connections`,
`@beyou/api/connections/connectionsApi`); everything else is in `src/connections/`.

- **The dashboard is still the first screen.** It is what loads the profile, starts the
  tutorial and shows the briefing, and the chat lives in a sheet held by `AgentWidget`. So the
  assistant is reached where it always was (the bar's centre button), and
  `AssistantHomeCard` under the dashboard header carries what a closed sheet cannot show: the
  way in, the note the assistant left (`proactive.unread`) and the approvals tray. The bar's
  button gets a dot (`nav-agent-dot`) and the label `NavAssistantWaiting` while either is true.
- **One slice, `connections`** (`connectionsSlice.ts`, phone-local like `tutorial`): the
  approval queue, the home summary and the connected apps. The thunks are in
  `connectionsActions.ts`. `refreshInbox` reads the queue and the summary together and shares
  one request between everyone asking; an answer that lands after the account changed is
  dropped (`auth.profile` identity). Bodies are shape-checked before they reach a render. The
  bar and the sheet only read the slice. The dashboard card, `AgentWidget` on every open and
  the `approvals` refresh domain are what fetch.
- **`ApprovalCard`** is the same card in the tray and inside a conversation. `PENDING` with an
  `errorKey` means approved and held (not connected, consent missing, API off): the card says
  why and keeps both buttons. `FAILED` is final. Approve passes a 45 s timeout
  (`APPROVAL_DECISION_TIMEOUT_MS`) and a ref blocks the second tap, since state is too late
  for a double tap. A `link` starting with `/` goes through `onInternalLink`; anything else is
  opened only as http(s).
- **Any tool segment with `approvalId` draws the card**, whatever the tool is called
  (`AgentSegments` → `ApprovalInline`). The assistant's pass stores `queueCalendarTask`, which
  is no registered tool. An id the queue does not hold gets one fresh read, then the chip
  with `ApprovalOld`. `useAgentChat` passes `approvalId` through and refreshes `approvals` as
  the tool finishes, before the turn ends, and again when a stored turn lists that domain.
- **`ApprovalsTray`** keeps a card answered in it where it was, now saying how it ended, until
  the tray is drawn anew. The dashboard remounts it on blur. `full` is the sheet's pane: it
  also says "nothing waits", "did not load" and lists what was decided lately.
- **`ConnectedApps`** is one block, in the sheet's apps pane and on the Second Brain screen
  under the source switches. Connecting calls `startGoogleConnection({ …, client: 'MOBILE' })`
  and hands `authUrl` to `Linking.openURL` only when it is http(s); a relative one (a server
  with no Google client) shows `CONNECTION_UNAVAILABLE`. A level past what Google granted
  comes back 409 `CONNECTION_CONSENT_NEEDED` and starts the same trip. The sheet closes as
  the browser opens (`onLeaving`), or it would cover the screen Google returns to.
- **The return** is `app/(app)/google-connected.tsx` (`beyou://google-connected?code&state`,
  or `?error=`). The ticket is good for one call: a ref covers strict effects and
  `googleReturn.ts` keeps one promise per `state` for a link opened twice. Signed out, it
  calls nothing and the root gate sends the person to sign-in.
- **beFree** (a finance ledger, administrator accounts only) is connected on the web, because
  its consent screen returns to the web address. `ConnectedApps` draws a status block
  (`befree-app`) only when `connections.befree` is there: the level, and `befree-on-web` saying
  where to connect, change the level or connect again. It starts nothing and has no control.
  A `BEFREE_ACTION` card shows the tool's title and every argument without a tap
  (`befreeArgumentLines`), since it is about money. The shared `CONNECTION_*` error keys are
  worded for Google, so both cards and the block pass them through `approvalErrorKey` /
  `befreeErrorKey` (`@beyou/state/connections/befreeRules`). Play build 67 predates the kind:
  it draws such a card with an empty kind label, and Approve still works.
- **Notion** (administrator accounts only for now) follows beFree: connected on the web, a
  status block here (`notion-app`, drawn only when `connections.notion` is there) with the
  level, the workspace name (`notion-workspace`) and `notion-on-web`. Notion's own screen has
  no reading-only choice, so `granted` is always both levels and the level set on the web is
  the whole limit. A `NOTION_ACTION` card lists every argument through `notionArgumentLines`
  (`@beyou/state/connections/notionRules`): Notion's arguments nest, so a label says where a
  value sits ("Pages · Properties · Title"), and a value marked `long` (a page's text) is cut
  to six lines until the card is opened with the details control. A done card may carry a
  `link` to the page, worded `ApprovalOpenNotion`. The notice under the block is picked by
  `connectionsPrivacyNoticeKey`, which names finances and Notion pages only while connected.
  A build that predates the kind draws the card with an empty kind label, like beFree's.
- **The sheet has four panes** (`AgentPane`): thread, history, `waiting` and `apps`.
  `openAgentPanelAt({ pane?, chatId? })` on the bus opens it somewhere; the target is parked
  for a minute at most, for a deep link that arrives before the widget subscribes. The note
  counts as read once its conversation is on screen (`markNoteSeen`).
- **A link to `/assistant` stays in the sheet.** The phone has no such route, and replies
  stored on 2026-12-11 link it for the queue and for Connected apps. `goToPage` in
  `AgentChatModal` shows the `waiting` pane while something waits and the `apps` pane
  otherwise. Any other path closes the sheet and pushes the route, as before.
- **Tests** share `__tests__/fixtures/connections.ts`. Live tool events are drawn on the next
  animation frame, so a test fires the event and awaits a frame inside `act`. Two taps in one
  render need the handler off the fiber (`pressHandler` in `ApprovalCard.test.tsx`):
  `fireEvent.press` is async in RNTL 14 and renders between presses.
- Not checked on a device: the dot's position on the disc, the sheet closing under the
  browser, and the deep link itself. Jest cannot see any of the three.

## Phone notifications for the assistant

Contract: the backend's `notification/push/` package and `api/push-notifications` in the docs
repo. Two notifications exist: the assistant's own check left a note, and something has waited
for an answer. Everything on the phone is in `src/push/`.

- **A build either has push or it does not, and the app must know which.** Asking Firebase for
  a token in a build compiled without `google-services.json` throws. `app.config.ts` adds the
  file, `extra.pushBuilt` and the `expo-notifications` plugin entry (the small icon
  `assets/notification-icon.png`, its tint, the default channel) only when
  `apps/mobile/google-services.json` exists, and `isPushBuilt()` reads the flag. Until the file
  is added every build is what it was, the switch is not drawn and `PushSync` does nothing. The
  file holds public identifiers and may be committed. The service account key belongs to the
  backend (`FCM_SERVICE_ACCOUNT_JSON`) and never comes near this repo. Android only: the iOS
  build has no push entitlement.
- **"On" is the stored token.** `pushStore` keeps the token registered for the signed-in
  account in SecureStore, and the server keeps the row for it. `assistantPush.ts` is the only
  writer: `turnOnAssistantPush` (channel, permission, token, `PUT /notification/push/device`),
  `turnOffAssistantPush`, `signOutAssistantPush` (the first thing the `logout` thunk does) and
  `syncAssistantPush` (every start, from `PushSync`).
- **The permission sheet appears only from the tap on the switch.** The channel is created
  before it, because Android 13 shows the sheet only to an app that has a channel. Nothing
  asks at start.
- **Every way out takes the token back twice**: `forget` at the server and
  `unregisterForNotificationsAsync` at Firebase, so a row the server was not told about dies at
  its next send. When neither worked (offline) the token is kept as a leftover and deleted at
  the next start. Sign-out forgets the local token BEFORE it calls the server: a dead session
  answers 401, the HTTP client dispatches `logout` again, and that second pass must find
  nothing to do.
- **`AssistantPushSwitch`** is drawn under Connected apps (once something is connected) and in
  `NotificationSection`. Both copies read `assistantPush` through `useSyncExternalStore`. It
  draws nothing unless the build has push AND `GET /notification/push` says `available`,
  except while it is on, since off must stay reachable.
- **A tap** is read by `pushTap.ts` as untrusted: `APPROVALS_WAITING` opens the sheet's
  `waiting` pane, `ASSISTANT_NOTE` opens the conversation when `chatId` is a UUID. `PushSync`
  keeps the tap that started the app until the session is back, and follows one tap once
  (`getLastNotificationResponse` and the listener can both deliver it). A notification Firebase
  itself drew hands over its whole extras bundle as `content.data`, so only named keys are read.
- **In the foreground** `setNotificationHandler` shows the two kinds as a banner without sound
  and leaves every other notification unshown, which is what the pomodoro's end had before a
  handler existed.
- `expo-notifications` is loaded through `src/lib/notificationsModule.ts`, shared with the
  pomodoro alert, for the reason written there.
- **Tests in this version of the testing library**: `render`, `fireEvent` and `unmount` return
  promises, and an `act` that is not awaited leaves the next test in the file without its
  effects. `PushSync.test.tsx` failed exactly that way until every one of them was awaited.
- Not checked on a device: the whole path. Jest covers the logic against a mocked package, and
  `expo prebuild` with a placeholder file was checked to add the Firebase plugin, five manifest
  entries and the icons in five densities. The first real build needs a look at the icon in
  the status bar, the tap from a killed app, and the permission sheet on Android 13.

## iOS (App Store build)

Bundle id `com.beyou.mobile`, same as Android. `app.json` carries the iOS block; `app.config.ts`
only adds what app.json cannot say and leaves the Android config untouched (`__tests__/appConfig.test.ts`).

- **Sign in with Apple** is required by App Store guideline 4.8 because Google sign-in is offered.
  `src/ui/auth/SocialSignIn.tsx` renders Apple's native button (`expo-apple-authentication`) above
  Google, at the same size. The button's title is localised by iOS ("Continuar com a Apple"), which
  is why `app.json` declares `locales` (en/pt `.lproj`): without them iOS would label it in English.
  The flow sends Apple's identity token, the RAW nonce (Apple gets its SHA-256, via `expo-crypto`),
  the authorization code and the first-time name to `POST /auth/apple/mobile`.
- **Google on iOS** needs `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` at prebuild time (URL scheme) and at
  bundle time (`iosClientId`). Without it `isGoogleSignInAvailable()` is false on iOS and the button
  is not rendered. Jest runs as iOS with no such env, so screen tests see Apple only when they mock
  `isAvailableAsync` to true (the global mock never settles, to keep screens inert).
- `expo-build-properties` adds `GoogleUtilities` and `RecaptchaInterop` with modular headers: the
  Google Sign-In pod's `AppCheckCore` is Swift and `pod install` refuses it otherwise.
- `app.config.ts` strips the `aps-environment` entitlement expo-notifications adds: the app only
  schedules local notifications, and the entitlement would force the Push capability on the App ID.
- `expo-image-picker` is configured with photo-library access only (camera and microphone strings
  removed), and `expo-secure-store` with no Face ID string: the app uses neither.
- `supportsTablet` is false: the layouts are phone-width, and an iPad build would need its own
  screenshots and review on iPad. iPads run the iPhone layout in compatibility mode.
- **Xcode 27 / iOS 27 SDK**: `expo-modules-jsi` needs 56.0.14+ (older ones fail to compile), pods
  with an iOS deployment target below 15 fail, and UIKit traps at launch for an app without the
  UIScene lifecycle, which SDK 56's AppDelegate does not adopt. Build with Xcode 26 until Expo
  ships scene support; a local Xcode 27 simulator build needs those three worked around by hand.
