import type { Schemas } from "@beyou/contracts";
import type {
    BriefingGoal,
    BriefingNarrative,
    BriefingOpenItem,
    BriefingRecoveryWindow,
    BriefingSecondBrain,
    BriefingStudyAhead,
    BriefingStudyEntry,
    BriefingToday,
    BriefingYesterday,
    DailyBriefing,
} from "@beyou/types/briefing/briefing";
import type {
    CalendarDay,
    CalendarGoalDue,
    CalendarMood,
    CalendarOverview,
    CalendarRoutineDay,
    CalendarTask,
    CalendarTaskInput,
} from "@beyou/types/calendar/calendar";
import type { DiagramLink, DiagramNode, DiagramResult, DiagramSpec } from "@beyou/types/notebook/diagram";
import type { BookFileUrl, BookHighlight, BookSearchHit, NormRect, PassageRef } from "@beyou/types/notebook/book";
import type { FocusCycle, FocusDay, FocusMicroTask } from "@beyou/types/focus/focus";
import type { MoodEntry } from "@beyou/types/mood/mood";
import type {
    QuickNote,
    QuickNoteCreateInput,
    QuickNoteEditInput,
    QuickNotePosition,
    QuickNoteTaskConversion,
} from "@beyou/types/quickNote/quickNote";
import type { QuickNoteTaskInput } from "./quickNote/quickNoteApi";
import type {
    SecondBrainAnswerResult,
    SecondBrainArea,
    SecondBrainDriftItem,
    SecondBrainFact,
    SecondBrainFactInput,
    SecondBrainInsight,
    SecondBrainItemPattern,
    SecondBrainMemoryGroup,
    SecondBrainMemorySubject,
    SecondBrainNote,
    SecondBrainOldNoteResult,
    SecondBrainOverview,
    SecondBrainPattern,
    SecondBrainQuestion,
    SecondBrainReviewArea,
    SecondBrainReviewDay,
    SecondBrainReviewGoalMove,
    SecondBrainReviewGoals,
    SecondBrainReviewMood,
    SecondBrainReviewRoutine,
    SecondBrainRoutine,
    SecondBrainSourceState,
    SecondBrainWeekPoint,
    SecondBrainWeeklyReview,
} from "@beyou/types/secondBrain/secondBrain";
import type { NotificationPreferencesPatch } from "./notification/notificationPreferences";
import type {
    Board,
    BoardChange,
    ArchivedTopic,
    BoardEdge,
    BoardNode,
    ChatMessage,
    ChatTurn,
    Citation,
    ContinueStudying,
    DiscoveredSource,
    DiscoveryResult,
    DraftChoice,
    DraftNode,
    DueCard,
    DueCards,
    FinishReview,
    Flashcard,
    LinkRef,
    MiniEdge,
    MiniNode,
    NotebookHome,
    NotebookPage,
    NotebookSource,
    NotebookTree,
    Overview,
    PageRef,
    PageSearchHit,
    PageStatus,
    Passage,
    QuizAnswer,
    QuizQuestion,
    QuizResult,
    ReviewResult,
    ReviewSummary,
    RoadmapDraft,
    RoadmapDraftRecord,
    RoadmapDraftSummary,
    StatusChange,
    StudyOutput,
    StudyRoom,
    StudyScopeOption,
    StudySetup,
    SuggestedNode,
    TopicDue,
    TopicSummary,
    TreeItem,
} from "@beyou/types/notebook/notebook";

/**
 * Compile-time checks that the hand-written client types still match the API contract.
 *
 * The briefing, calendar, focus, mood and notebook types in @beyou/types are written by hand for readable
 * names and narrow unions, and nothing tied them to the generated contract: a backend rename
 * passed every typecheck and turned into `undefined` on screen. Each line below says "every field
 * the client reads exists on the DTO the server sends". It checks names, not optionality, because
 * the generated schema marks most fields optional whatever the server guarantees.
 *
 * A failure here reads as `Type '"someField"' does not satisfy the constraint 'never'`: the field
 * was renamed or removed on the server, or the snapshot in @beyou/contracts needs refreshing.
 */
type FieldsMissingFromWire<Client, Wire> = Exclude<keyof Client, keyof Wire>;
type Matches<Missing extends never> = Missing;

export type ContractChecks = [
    // Daily briefing
    Matches<FieldsMissingFromWire<DailyBriefing, Schemas["DailyBriefingResponseDTO"]>>,
    Matches<FieldsMissingFromWire<BriefingYesterday, Schemas["YesterdayRecap"]>>,
    Matches<FieldsMissingFromWire<BriefingToday, Schemas["TodayAhead"]>>,
    Matches<FieldsMissingFromWire<BriefingOpenItem, Schemas["OpenItem"]>>,
    Matches<FieldsMissingFromWire<BriefingGoal, Schemas["GoalAhead"]>>,
    Matches<FieldsMissingFromWire<BriefingRecoveryWindow, Schemas["RecoveryWindow"]>>,
    Matches<FieldsMissingFromWire<BriefingNarrative, Schemas["BriefingNarrative"]>>,
    Matches<FieldsMissingFromWire<BriefingStudyAhead, Schemas["StudyAhead"]>>,
    Matches<FieldsMissingFromWire<BriefingStudyEntry, Schemas["Entry"]>>,
    Matches<FieldsMissingFromWire<BriefingSecondBrain, Schemas["BriefingSecondBrain"]>>,
    // Calendar
    Matches<FieldsMissingFromWire<CalendarTask, Schemas["CalendarTaskResponseDTO"]>>,
    Matches<FieldsMissingFromWire<CalendarTaskInput, Schemas["CalendarTaskRequestDTO"]>>,
    Matches<FieldsMissingFromWire<CalendarOverview, Schemas["CalendarOverviewDTO"]>>,
    Matches<FieldsMissingFromWire<CalendarDay, Schemas["CalendarDayDTO"]>>,
    Matches<FieldsMissingFromWire<CalendarRoutineDay, Schemas["CalendarRoutineDTO"]>>,
    Matches<FieldsMissingFromWire<CalendarGoalDue, Schemas["CalendarGoalDTO"]>>,
    Matches<FieldsMissingFromWire<CalendarMood, Schemas["CalendarMoodDTO"]>>,
    // Ideas board
    Matches<FieldsMissingFromWire<QuickNote, Schemas["QuickNoteResponseDTO"]>>,
    Matches<FieldsMissingFromWire<QuickNoteCreateInput, Schemas["QuickNoteCreateRequestDTO"]>>,
    Matches<FieldsMissingFromWire<QuickNoteEditInput, Schemas["QuickNoteEditRequestDTO"]>>,
    Matches<FieldsMissingFromWire<QuickNotePosition, Schemas["QuickNotePositionDTO"]>>,
    Matches<FieldsMissingFromWire<QuickNoteTaskConversion, Schemas["QuickNoteTaskConversionDTO"]>>,
    Matches<FieldsMissingFromWire<QuickNoteTaskInput, Schemas["CreateTaskRequestDTO"]>>,
    // Second Brain
    Matches<FieldsMissingFromWire<SecondBrainOverview, Schemas["SecondBrainOverviewDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainInsight, Schemas["SecondBrainInsightDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainQuestion, Schemas["SecondBrainQuestionDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainFact, Schemas["SecondBrainFactDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainFactInput, Schemas["SecondBrainFactRequestDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainSourceState, Schemas["SecondBrainSourceDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainRoutine, Schemas["SecondBrainRoutineDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainItemPattern, Schemas["SecondBrainRoutineItemDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainArea, Schemas["SecondBrainAreaDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainAnswerResult, Schemas["SecondBrainAnswerResultDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainMemoryGroup, Schemas["SecondBrainMemoryGroupDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainMemorySubject, Schemas["SecondBrainMemorySubjectDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainNote, Schemas["SecondBrainNoteDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainOldNoteResult, Schemas["SecondBrainOldNoteResultDTO"]>>,
    // Second Brain: the weekly review, patterns and drift. The server nests the review's records
    // inside SecondBrainWeeklyReviewDTO, and its API document lists a nested record under its
    // short name (Routine, Day, Item, Goals and so on).
    Matches<FieldsMissingFromWire<SecondBrainWeeklyReview, Schemas["SecondBrainWeeklyReviewDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainReviewRoutine, Schemas["Routine"]>>,
    Matches<FieldsMissingFromWire<SecondBrainReviewDay, Schemas["Day"]>>,
    Matches<FieldsMissingFromWire<SecondBrainItemPattern, Schemas["Item"]>>,
    Matches<FieldsMissingFromWire<SecondBrainReviewGoals, Schemas["Goals"]>>,
    Matches<FieldsMissingFromWire<SecondBrainReviewGoals["completed"][number], Schemas["GoalDone"]>>,
    Matches<FieldsMissingFromWire<SecondBrainReviewGoals["behind"][number], Schemas["GoalBehind"]>>,
    Matches<FieldsMissingFromWire<SecondBrainReviewGoalMove, Schemas["GoalMoved"]>>,
    Matches<FieldsMissingFromWire<SecondBrainReviewArea, Schemas["Area"]>>,
    Matches<FieldsMissingFromWire<SecondBrainReviewMood, Schemas["Mood"]>>,
    Matches<FieldsMissingFromWire<SecondBrainWeekPoint, Schemas["SecondBrainWeekPointDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainPattern, Schemas["SecondBrainPatternDTO"]>>,
    Matches<FieldsMissingFromWire<SecondBrainDriftItem, Schemas["SecondBrainDriftItemDTO"]>>,
    // Notification preferences: the response is the generated type itself, so only the patch is checked
    Matches<FieldsMissingFromWire<NotificationPreferencesPatch, Schemas["UpdateNotificationPreferencesDTO"]>>,
    // Mood
    Matches<FieldsMissingFromWire<MoodEntry, Schemas["MoodEntryResponseDTO"]>>,
    // Focus
    Matches<FieldsMissingFromWire<FocusCycle, Schemas["FocusCycleResponseDTO"]>>,
    Matches<FieldsMissingFromWire<FocusMicroTask, Schemas["FocusMicroTaskResponseDTO"]>>,
    Matches<FieldsMissingFromWire<FocusDay, Schemas["FocusDayResponseDTO"]>>,
    // Notebook: pages, home, trees and search
    Matches<FieldsMissingFromWire<NotebookPage, Schemas["PageResponseDTO"]>>,
    Matches<FieldsMissingFromWire<PageRef, Schemas["PageRefDTO"]>>,
    Matches<FieldsMissingFromWire<LinkRef, Schemas["LinkRefDTO"]>>,
    Matches<FieldsMissingFromWire<NotebookHome, Schemas["HomeResponseDTO"]>>,
    Matches<FieldsMissingFromWire<ContinueStudying, Schemas["ContinueDTO"]>>,
    Matches<FieldsMissingFromWire<TopicSummary, Schemas["TopicSummaryDTO"]>>,
    Matches<FieldsMissingFromWire<ReviewSummary, Schemas["ReviewSummaryDTO"]>>,
    Matches<FieldsMissingFromWire<TopicDue, Schemas["TopicDueDTO"]>>,
    Matches<FieldsMissingFromWire<ArchivedTopic, Schemas["ArchivedTopicDTO"]>>,
    Matches<FieldsMissingFromWire<NotebookTree, Schemas["TreeResponseDTO"]>>,
    Matches<FieldsMissingFromWire<TreeItem, Schemas["TreeItemDTO"]>>,
    Matches<FieldsMissingFromWire<PageStatus, Schemas["PageStatusDTO"]>>,
    Matches<FieldsMissingFromWire<StatusChange, Schemas["StatusChangeResponseDTO"]>>,
    Matches<FieldsMissingFromWire<PageSearchHit, Schemas["PageSearchHitDTO"]>>,
    // Notebook: boards
    Matches<FieldsMissingFromWire<Board, Schemas["BoardResponseDTO"]>>,
    Matches<FieldsMissingFromWire<BoardNode, Schemas["BoardNodeDTO"]>>,
    Matches<FieldsMissingFromWire<BoardEdge, Schemas["BoardEdgeDTO"]>>,
    Matches<FieldsMissingFromWire<BoardChange, Schemas["BoardChangeResponseDTO"]>>,
    Matches<FieldsMissingFromWire<MiniNode, Schemas["MiniNodeDTO"]>>,
    Matches<FieldsMissingFromWire<MiniEdge, Schemas["MiniEdgeDTO"]>>,
    // Notebook: cards and review
    Matches<FieldsMissingFromWire<Flashcard, Schemas["CardDTO"]>>,
    Matches<FieldsMissingFromWire<DueCard, Schemas["DueCardDTO"]>>,
    Matches<FieldsMissingFromWire<DueCards, Schemas["DueCardsResponseDTO"]>>,
    Matches<FieldsMissingFromWire<ReviewResult, Schemas["ReviewResponseDTO"]>>,
    Matches<FieldsMissingFromWire<FinishReview, Schemas["FinishReviewResponseDTO"]>>,
    // Notebook: sources and the study room
    Matches<FieldsMissingFromWire<NotebookSource, Schemas["SourceDTO"]>>,
    Matches<FieldsMissingFromWire<Passage, Schemas["PassageDTO"]>>,
    Matches<FieldsMissingFromWire<Citation, Schemas["CitationDTO"]>>,
    Matches<FieldsMissingFromWire<ChatMessage, Schemas["ChatMessageDTO"]>>,
    Matches<FieldsMissingFromWire<ChatTurn, Schemas["ChatTurnDTO"]>>,
    // Notebook: the book reader
    Matches<FieldsMissingFromWire<BookHighlight, Schemas["HighlightDTO"]>>,
    Matches<FieldsMissingFromWire<NormRect, Schemas["RectDTO"]>>,
    Matches<FieldsMissingFromWire<BookSearchHit, Schemas["BookSearchHitDTO"]>>,
    Matches<FieldsMissingFromWire<BookFileUrl, Schemas["BookFileUrlDTO"]>>,
    Matches<FieldsMissingFromWire<PassageRef, Schemas["PassageRefDTO"]>>,
    Matches<FieldsMissingFromWire<StudyOutput, Schemas["StudyOutputDTO"]>>,
    Matches<FieldsMissingFromWire<Overview, Schemas["OverviewDTO"]>>,
    Matches<FieldsMissingFromWire<QuizQuestion, Schemas["QuizQuestionDTO"]>>,
    Matches<FieldsMissingFromWire<QuizAnswer, Schemas["QuizAnswerDTO"]>>,
    Matches<FieldsMissingFromWire<QuizResult, Schemas["QuizResultDTO"]>>,
    Matches<FieldsMissingFromWire<StudyRoom, Schemas["StudyResponseDTO"]>>,
    Matches<FieldsMissingFromWire<StudySetup, Schemas["StudySetupDTO"]>>,
    Matches<FieldsMissingFromWire<StudyScopeOption, Schemas["StudyScopeOptionDTO"]>>,
    Matches<FieldsMissingFromWire<DiscoveredSource, Schemas["DiscoveredSourceDTO"]>>,
    Matches<FieldsMissingFromWire<DiscoveryResult, Schemas["DiscoveryResultDTO"]>>,
    // Notebook: diagrams
    Matches<FieldsMissingFromWire<DiagramSpec, Schemas["DiagramSpec"]>>,
    Matches<FieldsMissingFromWire<DiagramNode, Schemas["DiagramNode"]>>,
    Matches<FieldsMissingFromWire<DiagramLink, Schemas["DiagramLink"]>>,
    Matches<FieldsMissingFromWire<DiagramResult, Schemas["DiagramResultDTO"]>>,
    // Notebook: AI roadmap drafts
    Matches<FieldsMissingFromWire<DraftNode, Schemas["DraftNodeDTO"]>>,
    Matches<FieldsMissingFromWire<RoadmapDraft, Schemas["RoadmapDraftDTO"]>>,
    Matches<FieldsMissingFromWire<RoadmapDraftRecord, Schemas["RoadmapDraftRecordDTO"]>>,
    Matches<FieldsMissingFromWire<RoadmapDraftSummary, Schemas["RoadmapDraftSummaryDTO"]>>,
    Matches<FieldsMissingFromWire<DraftChoice, Schemas["DraftChoiceDTO"]>>,
    Matches<FieldsMissingFromWire<SuggestedNode, Schemas["SuggestedNodeDTO"]>>,
];
