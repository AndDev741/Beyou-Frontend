// rootReducer + RootState
export { default as rootReducer } from './rootReducer';
export type { RootState } from './rootReducer';

// authentication
export { successRegisterEnter } from './authentication/registerSlice';

// user / perfil
// `nameEnter` collides with category's `nameEnter`, so it is aliased here as
// `perfilNameEnter`. Existing consumers import the unaliased `nameEnter` via the
// deep path @beyou/state/user/perfilSlice; the alias keeps the barrel namespace clean.
export {
  hydratePerfil,
  nameEnter as perfilNameEnter,
  emailEnter,
  phraseEnter,
  phraseAuthorEnter,
  constanceEnter,
  constanceDormantEnter,
  photoEnter,
  isGoogleAccountEnter,
  checkRecorded,
  checkedItemsInScheduledRoutineEnter,
  totalItemsInScheduledRoutineEnter,
  widgetsIdInUseEnter,
  themeInUseEnter,
  xpEnter,
  levelEnter,
  nextLevelXpEnter,
  actualLevelXpEnter,
  maxConstanceEnter,
  alreadyIncreaseConstanceTodayEnter,
  languageInUserEnter,
  tutorialCompletedEnter,
  timezoneEnter,
  xpDecayStrategyEnter,
} from './user/perfilSlice';

// category
export { enterCategories, updateCategorie, refreshCategorie } from './category/categoriesSlice';
// editCategorySlice: editModeEnter and nameEnter collide — import via deep path @beyou/state/category/editCategorySlice
export { idEnter, descriptionEnter, iconEnter } from './category/editCategorySlice';

// celebration
export type { Celebration } from './celebration/celebrationSlice';
export { celebrationPushed, celebrationShifted } from './celebration/celebrationSlice';

// focus
export type { FocusMode } from './focus/focusSlice';
export { restoreFocusState } from './focus/focusSlice';
export {
    focusEntered,
    focusReturnConsumed,
    focusModeChanged,
    focusStartResolved,
    focusItemSelected,
    focusMovedBy,
    focusExited,
    cycleSelected,
    pomodoroSettingsChanged,
    microTasksLoaded,
    microTaskUpserted,
    microTasksReordered,
    microTaskRemoved,
    pomodoroStarted,
    pomodoroPaused,
    pomodoroResumed,
    pomodoroLengthChanged,
    pomodoroCycleCompleted,
    pomodoroSkipped,
    pomodoroAbandoned,
} from './focus/focusSlice';
export { getFocusItems, isFocusItemChecked, isFocusItemSkipped, isFocusItemOpen, selectedFocusGroupId } from './focus/focusItems';
export type { FocusItem } from './focus/focusItems';
export { resolveFocusStart, minutesOfDay } from './focus/resolveFocusStart';
export { FOCUS_REASON_LABEL_KEY, reasonIsFromClock } from './focus/focusLabels';
export {
    isMicroTaskDone,
    normalizeMicroTaskName,
    suggestMicroTask,
    MICRO_TASK_MAX_LENGTH,
} from './focus/microTasks';
export type { FocusMicroTask, MicroTasksByItem } from './focus/microTasks';
export {
    cycleMinutes,
    itemWindowMinutes,
    remainingMs,
    timerStatus,
    formatRemaining,
    clampCycleMinutes,
    clampLongBreakEvery,
    nextCycleKind,
    pomodoroNumber,
    toServerCycleKind,
    CYCLE_KINDS,
    CYCLE_LABEL_KEY,
    CYCLE_MESSAGE_KEY,
    DEFAULT_POMODORO_SETTINGS,
    MIN_CYCLE_MINUTES,
    MAX_CYCLE_MINUTES,
    MIN_LONG_BREAK_EVERY,
    MAX_LONG_BREAK_EVERY,
} from './focus/pomodoro';
export type {
    FocusTimer,
    CycleKind,
    TimerStatus,
    PomodoroSettings,
} from './focus/pomodoro';
export type { FocusStart, FocusStartReason } from './focus/resolveFocusStart';
export { toMinutes, fromMinutes, MINUTES_PER_DAY } from './routine/minutes';

// gamification
export { STREAK_MILESTONES } from './gamification/streakMilestones';
export { applyRefreshUi } from './user/refreshUiThunk';
export type { ApplyRefreshUiOptions, PreviousProgress } from './user/refreshUiThunk';

// dashboard helpers (pure, platform-agnostic)
export { getGreetingKey, calculateLevelProgress } from './dashboard/helpers';
export type { GreetingKey } from './dashboard/helpers';

// check-day history (pure, platform-agnostic)
export {
  OUTCOME_LABEL_KEY,
  TODAY_OPEN_LABEL_KEY,
  checkDayTone,
  checkDayLabelKey,
  stripRange,
  heatmapRange,
  weekAlignedCells,
  takeLastDays,
  countDone,
} from './checkday/checkStrip';
export type { CheckTone } from './checkday/checkStrip';
export { formatFirstCheckIn } from './checkday/formatCheckDate';
export {
  todayInZone,
  addDaysIso,
  weekdayIndexIso,
  daysBetweenIso,
  isIsoDay,
  msUntilNextMidnight,
  MS_PER_DAY,
} from './date/isoDay';

// Daily Briefing — the new-day dialog's rules, shared so the two clients cannot drift
export {
  BRIEFING_PAGES,
  shouldOpenBriefing,
  resolveOpenItem,
  groupOpenItemsByDay,
  allOpenItems,
  recoveryIsUrgent,
  briefingGoals,
  briefingStudy,
  briefingStudyRecap,
  briefingSecondBrain,
  NARRATIVE_POLL_DELAYS_MS,
  NARRATIVE_GAVE_UP,
  withNarrative,
  pollNarrative,
  goalPaceMessage,
  showsExpectedPace,
} from './briefing/briefingRules';
export type {
  BriefingPage,
  BriefingGateInput,
  BriefingDayGroup,
  GoalPaceMessage,
  GoalPaceTone,
} from './briefing/briefingRules';

// mood + journaling
export {
  enterMoodEntries,
  upsertMoodEntry,
  removeMoodEntry,
  clearMoodEntries,
} from './mood/moodSlice';
export {
  MOOD_LEVELS,
  moodLabelKey,
  indexByDate,
  addDays,
  weekEnding,
  journalStreak,
  averageMood,
  nearestLevel,
  monthRange,
  monthGrid,
} from './mood/moodStats';

// Ideas board: quick notes, where they sit, and what "make it a task" fills the form with
export {
  quickNotesLoaded,
  archivedQuickNotesLoaded,
  quickNoteUpserted,
  quickNoteRemoved,
  quickNotesMoved,
} from './quickNote/quickNotesSlice';
export type { QuickNotesState } from './quickNote/quickNotesSlice';
export { byStackOrder, dropPosition, nextZ, quickNoteTaskPrefill } from './quickNote/quickNoteHelpers';
export { refreshQuickNotes } from './quickNote/refreshQuickNotes';
export { noteColors } from './quickNote/noteColors';
export type { NotePaint } from './quickNote/noteColors';

// calendar: day grids, week ranges and keeping a fetched overview in step with local writes
export {
  monthOfIso,
  shiftMonth,
  firstOfMonth,
  weekStartOf,
  weekDaysOf,
  monthGridDays,
  rangeForView,
  isInMonth,
  hourOf,
  sortCalendarTasks,
  splitTasksByTime,
  advanceLabelKey,
  emptyCalendarDay,
  dayFromOverview,
  upsertTaskInOverview,
  removeTaskFromOverview,
} from './calendar/calendarDates';
export type { CalendarView, MonthCursor } from './calendar/calendarDates';
export { announceCalendarChange, onCalendarChange } from './calendar/calendarChanges';

// dashboard widgets (ids shared by web + mobile)
export { WIDGET_IDS, BIG_WIDGETS } from './dashboard/widgets';
export type { WidgetId } from './dashboard/widgets';

// errorHandler
export { defaultErrorEnter } from './errorHandler/errorHandlerSlice';

// goals
export { enterGoals, updateGoal } from './goal/goalsSlice';
export { sortGoalsByTime } from './goal/sortGoalsByTime';
export { parseLocalDate } from './date/parseLocalDate';
export { formatGoalDeadline } from './goal/formatGoalDeadline';
export type { DeadlineShape } from './goal/formatGoalDeadline';
export type { SortedGoals } from './goal/sortGoalsByTime';
export {
  MAX_GOAL_DEPTH,
  goalProgress,
  childrenOf,
  rootGoals,
  hasChildren,
  ancestorsOf,
  descendantsOf,
  depthOf,
  subtreeHeight,
  childrenSummary,
  allChildrenComplete,
  eligibleParents,
  buildGoalTree,
  rootsForFilter,
} from './goal/goalTree';
export type { GoalChildrenSummary, GoalTreeNode } from './goal/goalTree';
export { isGoalArchived, activeGoals, archivedGoals, applyArchiveResult } from './goal/goalArchive';
export {
  GOAL_VIEWER_SORT_KEYS,
  GOAL_VIEWER_LAYOUTS,
  DEFAULT_GOAL_VIEWER_LAYOUT,
  isGoalViewerSortKey,
  isGoalViewerLayout,
  goalViewerLayoutFrom,
  orderGoalsForViewer,
  viewerIndexFor,
  viewerSlideFor,
} from './goal/goalViewer';
export type { GoalViewerSortKey, GoalViewerFilter, GoalViewerLayout, GoalViewerSlide } from './goal/goalViewer';
// editGoalSlice: editModeEnter, editDescriptionEnter, editIconIdEnter collide — import via deep path @beyou/state/goal/editGoalSlice
export {
  editGoalIdEnter,
  editTitleEnter,
  editTargetValueEnter,
  editUnitEnter,
  editCurrentValueEnter,
  editCompleteEnter,
  editCategoryEnter,
  editMotivationEnter,
  editStartDateEnter,
  editEndDateEnter,
  editXpRewardEnter,
  editStatusEnter,
  editTermEnter,
  editParentIdEnter,
} from './goal/editGoalSlice';

// habits
export { enterHabits, refreshHabit } from './habit/habitsSlice';
// editHabitSlice: editModeEnter, editIdEnter, editNameEnter, editDescriptionEnter, editIconIdEnter,
//   editImportanceEnter, editDificultyEnter, editCaegoriesIdEnter collide — import via deep path @beyou/state/habit/editHabitSlice
export { editMotivationalPhraseEnter } from './habit/editHabitSlice';

// routines
export { enterRoutines } from './routine/routinesSlice';
export { enterTodayRoutine, refreshItemGroup } from './routine/todayRoutineSlice';
export {
  enterSnapshot,
  enterSnapshots,
  clearSnapshot,
  enterSnapshotDates,
  setSelectedDate,
  setSnapshotLoading,
  updateSnapshotCheck,
} from './routine/snapshotSlice';
// editRoutineSlice: editModeEnter collides — import via deep path @beyou/state/routine/editRoutineSlice
export { routineEnter } from './routine/editRoutineSlice';

// tasks
export { enterTasks } from './task/tasksSlice';
// editTaskSlice: editModeEnter, editIdEnter, editNameEnter, editDescriptionEnter, editIconIdEnter,
//   editImportanceEnter, editDificultyEnter, editCaegoriesIdEnter collide — import via deep path @beyou/state/task/editTaskSlice
export { editOneTimeTaskEnter } from './task/editTaskSlice';

// viewFilters
export type { ViewSortKey } from './viewFilters/viewFiltersSlice';
export { setViewSort, hydrateViewFilters } from './viewFilters/viewFiltersSlice';
export { sortHabits, HABIT_SORT_KEYS } from './viewFilters/sortHabits';
export type { HabitSortKey } from './viewFilters/sortHabits';
export { sortRoutines, ROUTINE_SORT_KEYS } from './viewFilters/sortRoutines';
export type { RoutineSortKey } from './viewFilters/sortRoutines';
export { sortGoals, GOAL_SORT_KEYS } from './viewFilters/sortGoals';
export type { GoalSortKey } from './viewFilters/sortGoals';
export { sortCategories, CATEGORY_SORT_KEYS } from './viewFilters/sortCategories';
export type { CategorySortKey } from './viewFilters/sortCategories';
export { sortTasks, TASK_SORT_KEYS } from './viewFilters/sortTasks';
export type { TaskSortKey } from './viewFilters/sortTasks';
export {
    getRoutineStats,
    getSectionStats,
    isListRoutine,
    getListItems,
    getListStats,
    countItemsInRoutine,
    formatTime,
    formatTimeRange,
    getTimeOfDay,
} from './routine/routineMetrics';
export {
    WEEK_DAYS,
    WEEK_DAYS_SUNDAY_FIRST,
    SHORT_DAY_KEY,
    toWeekDay,
    weekDayOfIso,
    todayWeekDay,
    normalizeItemDays,
    followsRoutine,
    isItemActiveOn,
    toggleItemDay,
    formatItemDays,
    itemDaysMissSchedule,
} from './routine/itemDays';
export { suggestSlots } from './routine/suggestSlots';
export type { RoutineStats, SectionStats } from './routine/routineMetrics';
export { seriesFor as xpSeriesFor } from './xp/xpSeries';

// study notebook
export {
    enterNotebookHome,
    enterNotebookPage,
    removeNotebookPage,
    enterNotebookTree,
    enterBoard,
    upsertBoardNode,
    removeBoardNode,
    moveBoardNodes,
    enterBoardEdge,
    removeBoardEdge,
    notebookStatusesChanged,
    notebookPageDetailsChanged,
    clearNotebook,
} from './notebook/notebookSlice';
export type { NotebookState } from './notebook/notebookSlice';
export { applyStatuses } from './notebook/notebookStatus';
export { applyPageDetails } from './notebook/notebookDetails';
export type { PageDetails } from './notebook/notebookDetails';
export { pathLevels, prerequisitesOf, progressShare } from './notebook/notebookPath';
export { notebookPageIdFromPath, refreshNotebook } from './notebook/refreshNotebook';
// study cycles
export {
    enterStudyToday,
    enterStudyCycles,
    enterStudyCycle,
    removeStudyCycle,
    clearStudyCycles,
} from './notebook/studyCycleSlice';
export type { StudyCyclesState } from './notebook/studyCycleSlice';
export { refreshStudyCycles } from './notebook/refreshStudyCycles';
export {
    WEEKDAYS,
    formatStudyMinutes,
    weekMinutes,
    orderedDays,
    factsOfBlock,
    isConceptBlock,
    blockTitle,
    blockTitleRoot,
    blockFigure,
    isClosed,
    nextBlockOfTopic,
    creditTarget,
    lapShare,
    factsOfEntry,
    lapBlockStateLabelKey,
    blockPage,
    blockDetail,
    detailText,
    currentEntry,
    conceptComesBackAt,
    previewCredit,
    blockRequestOf,
    moveBlock,
    topicWeight,
    weekdayOf,
    mondayOf,
    weekFrom,
    historyTotals,
    conceptUndecided,
    entryConceptUndecided,
} from './notebook/studyCycleView';
export type { BlockFacts, BlockFigure, CreditStep, DetailPart } from './notebook/studyCycleView';
export {
    subjectForest,
    subjectOptions,
    subjectSubtree,
    forestOfTrees,
    subjectLabel,
} from './notebook/studyCycleSubjects';
export type { SubjectDisabledReason, SubjectNode, SubjectOption } from './notebook/studyCycleSubjects';
export { blockPlainText, mergeDocuments, resolveMerge, sameBlock, sameDocument } from './notebook/mergeDocuments';
export { DocumentSync, parseDocument } from './notebook/documentSync';
export { documentPatch, hasBlockWithoutId, initialBlocks, isEmptyDocument } from './notebook/editorDocument';
export type { DocumentPatch } from './notebook/editorDocument';
export { CODE_LANGUAGES, hasUnknownLanguage, normalizeCodeLanguage, withKnownLanguages } from './notebook/codeLanguages';
export {
    AI_SLOW_AFTER_SECONDS,
    DRAFT_CHOICES_SAVE_MS,
    DRAFT_HOURS,
    DRAFT_POLL_MS,
    DRAFTS_POLL_MS,
    EMPTY_DRAFT_FORM,
    draftChoices,
    draftForm,
    draftPlan,
    draftRequest,
    draftRows,
    formatElapsed,
    topicFromDraft,
} from './notebook/roadmapDraft';
export type { DraftForm, DraftRow } from './notebook/roadmapDraft';
export type { DocumentSyncDeps, SaveAnswer, ServerPage, SyncEditor, SyncStatus } from './notebook/documentSync';
export type { ConflictChoice, DocBlock, MergeConflict, MergeResult } from './notebook/mergeDocuments';
export {
    DEFAULT_DIAGRAM_WIDTH,
    diagramColors,
    diagramText,
    layoutDiagram,
    newDiagramBlock,
    parseDiagramProp,
    sanitizeDiagram,
    sceneToSvg,
    serializeDiagram,
    shapePaint,
    textColor,
} from './notebook/diagram';
export type {
    DiagramColors, DiagramScene, PathRole, RectRole, SceneDot, SceneHead, ScenePath, ScenePill, SceneRect, SceneShape,
    SceneText, TextRole, ToneColors,
} from './notebook/diagram';

// Second Brain: the page's judgements, shared by web and mobile
export {
  SECOND_BRAIN_VERDICT,
  SECOND_BRAIN_QUESTION_LABEL,
  SECOND_BRAIN_FACT_TITLE,
  SECOND_BRAIN_SOURCE_TEXT,
  SECOND_BRAIN_REFILL_EVERY_MS,
  SECOND_BRAIN_REVIEW_WRITE_EVERY_MS,
  SECOND_BRAIN_MEMORY_OTHER_GROUP,
  SECOND_BRAIN_PATTERN,
  canActOnAnswer,
  secondBrainAiInUse,
  secondBrainAnswerLeftNotes,
  secondBrainAreaEnds,
  secondBrainDayName,
  secondBrainDayPercent,
  secondBrainDriftDraft,
  secondBrainDriftKey,
  secondBrainDriftMessage,
  secondBrainFactOriginLabel,
  secondBrainGroupHeading,
  secondBrainIntentionIsOpen,
  secondBrainLastClosedWeek,
  secondBrainMemoryWithNote,
  secondBrainMemoryWithoutNote,
  secondBrainNoteCount,
  secondBrainNoteDate,
  secondBrainNoteOriginLabel,
  secondBrainOverviewIsFresh,
  secondBrainOverviewLanded,
  secondBrainPageDefaults,
  secondBrainPatternDraft,
  secondBrainPatternKey,
  secondBrainPatternMessage,
  secondBrainRefillIsDue,
  secondBrainReviewDayMessage,
  secondBrainReviewDelta,
  secondBrainReviewGoalBehindMessage,
  secondBrainReviewHistory,
  secondBrainReviewMoodMessage,
  secondBrainReviewMovedAreas,
  secondBrainReviewNeedsSeen,
  secondBrainReviewOpenCount,
  secondBrainReviewWriteIsDue,
  secondBrainSourceEnabled,
  secondBrainSubjectKey,
  secondBrainSubjectLabel,
  secondBrainWeekLabel,
  secondBrainWeekMessage,
  secondBrainWeekRange,
  secondBrainWeekdayName,
  secondBrainWeeksHaveData,
} from './secondBrain/secondBrainRules';
export type {
  SecondBrainDelta,
  SecondBrainMessage,
  SecondBrainVerdictTone,
  SecondBrainWeekdayWidth,
} from './secondBrain/secondBrainRules';
// Second Brain: "the assistant wrote to memory, read the page again"
export { refreshSecondBrain, onSecondBrainRefresh } from './secondBrain/secondBrainChanges';
