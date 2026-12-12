/**
 * What the chat does with each assistant tool, shared by web and mobile.
 *
 * Both apps used to carry their own copy of these lists, matching only because every new tool was
 * added twice by hand. The data lives here; each app keeps nothing but the icon it draws for a
 * destination, since lucide ships a different package per platform.
 */

/**
 * READ tools: they become a quiet chip ("Routines read"), which is all anyone needs to know about
 * them. Everything else writes something, and a write becomes a card with a link to check what
 * the agent did.
 */
export const READ_TOOLS: ReadonlySet<string> = new Set([
  'getUserHabits',
  'getUserCategories',
  'getUserTasks',
  'getUserGoals',
  'getUserRoutines',
  'getTodayRoutine',
  'getUserSchedules',
  'getUserConfiguration',
  // getItemMicroTasks materialises pinned names as it reads, so it is not a pure get. It is a
  // chip anyway: nothing the person asked for changed, and "your micro-tasks, re-pinned" is not
  // a sentence anyone wants in a chat transcript.
  'getItemMicroTasks',
  'getFocusDay',
  'getUserMoodHistory',
  'listStudyTopics',
  'getStudyPlanForToday',
  'getStudyBoard',
  'getStudyToday',
  'listStudyCycles',
  'getStudyCycle',
  'listStudySessions',
  'getQuickNotes',
  'getCalendar',
  // Reads the notes Beyou keeps about a habit, goal, routine or category, when the
  // conversation comes to it. Nothing changes.
  'readItemNotes',
  // Reads the newest weekly review, the patterns and the drift list from Second Brain. The page
  // they live on did not change, so there is nothing to link to.
  'readSecondBrainWeek',
  // Shows a diagram in the chat and saves nothing. The segment carries the diagram, and both
  // apps draw it as a card (see DIAGRAM_TOOLS) before this set is ever asked.
  'showDiagram',
  // Outside apps. Reading Google Calendar or Gmail changes nothing there or here, and the
  // approval queue is read the same way. `getGoogleCalendar` has "Calendar" in its name and
  // would otherwise be sent to Beyou's own calendar page as if something had been written.
  'getGoogleCalendar',
  'searchGmail',
  'readGmailMessage',
  'getPendingApprovals',
  // beFree, the finance ledger an administrator can connect. Both only read: the list of what
  // beFree offers, and a call to one of its read-only tools.
  'listBefreeTools',
  'callBefreeRead',
  // Notion, the same pair: what Notion offers, and a call to one of its tools that only reads.
  'listNotionTools',
  'callNotionRead',
]);

/**
 * Tools whose segment carries a `diagram` the chat draws: `showDiagram` inline, with a way to save
 * it, and `addStudyDiagram` as a card for the page it went to. Apps check this before the
 * read/write split, so neither becomes a plain chip or a plain card.
 */
export const DIAGRAM_TOOLS: ReadonlySet<string> = new Set(['showDiagram', 'addStudyDiagram']);

export function isDiagramTool(tool: string | undefined): boolean {
  return !!tool && DIAGRAM_TOOLS.has(tool);
}

/**
 * Names that mention TWO entities (`addTaskToRoutineSection`) would match the wrong pattern
 * first; what you want to check in those cases is the routine.
 */
export const ROUTINE_ITEM_TOOLS: ReadonlySet<string> = new Set([
  'addTaskToRoutineSection',
  'addHabitToRoutineSection',
  'removeRoutineItem',
]);

/**
 * The same trap, worse: every micro-task tool has "Task" in its name and none of them has
 * anything to do with the tasks page. `/Task/` matched them all and sent people to /tasks to look
 * for something that was never going to be there. Listed by name rather than fixed with a
 * cleverer pattern, because a name is what the next tool will also be added as.
 */
export const FOCUS_TOOLS: ReadonlySet<string> = new Set([
  'addMicroTask',
  'toggleMicroTask',
  'pinMicroTask',
  'deleteMicroTask',
  'reorderMicroTasks',
]);

/**
 * What the assistant remembers lives on the Second Brain page, where the person reads, corrects
 * and deletes it, so a save becomes a card that links there. `rememberAboutItem` names no
 * entity, so no pattern below would catch it, and listing both keeps the pair together.
 *
 * `updateChatContext` (the note each conversation keeps about itself) and `updateGlobalContext`
 * (the account-wide hidden note, removed from the backend; old transcripts still carry it) stay
 * out on purpose: neither has a screen to check, so they render as a chip.
 */
export const SECOND_BRAIN_TOOLS: ReadonlySet<string> = new Set(['rememberAboutUser', 'rememberAboutItem']);

/**
 * Tools that do nothing yet: they put a Google Calendar event, an email, a change to the
 * beFree ledger or a change in Notion in the approval queue and return. Their segment carries
 * an `approvalId`, and both apps draw the approval card for it (Approve / Reject) before the
 * chip-or-card split is ever asked.
 *
 * They have no screen to link to, on purpose. Nothing was written, so a card saying "Calendar"
 * would send the person to look for an event that is still waiting for them, and
 * `queueGoogleCalendarEvent` matches /Calendar/ below. Without an `approvalId` (a failed call,
 * an older server) they fall back to a chip.
 */
export const APPROVAL_TOOLS: ReadonlySet<string> = new Set([
  'queueGoogleCalendarEvent',
  'queueEmail',
  // A change to the beFree ledger, proposed and waiting like the two above.
  'queueBefreeAction',
  // A change in the Notion workspace, the same.
  'queueNotionAction',
]);

export function isApprovalTool(tool: string | undefined): boolean {
  return !!tool && APPROVAL_TOOLS.has(tool);
}

/** The screens a write card can link to. Each app maps these to its own icon. */
export type ToolDestinationKey =
  | 'habits'
  | 'categories'
  | 'tasks'
  | 'goals'
  | 'routines'
  | 'mood'
  | 'notebook'
  | 'configuration'
  | 'focus'
  | 'ideas'
  | 'calendar'
  | 'secondBrain';

/** Where a write tool points: route and link label. */
export type ToolDestination = { key: ToolDestinationKey; route: string; labelKey: string };

const SCREENS: Record<ToolDestinationKey, ToolDestination> = {
  habits: { key: 'habits', route: '/habits', labelKey: 'Habits' },
  categories: { key: 'categories', route: '/categories', labelKey: 'Categories' },
  tasks: { key: 'tasks', route: '/tasks', labelKey: 'Tasks' },
  goals: { key: 'goals', route: '/goals', labelKey: 'Goals' },
  routines: { key: 'routines', route: '/routines', labelKey: 'Routines' },
  mood: { key: 'mood', route: '/mood', labelKey: 'Mood' },
  notebook: { key: 'notebook', route: '/notebook', labelKey: 'Notebook' },
  configuration: { key: 'configuration', route: '/configuration', labelKey: 'Config' },
  focus: { key: 'focus', route: '/focus', labelKey: 'FocusTitle' },
  ideas: { key: 'ideas', route: '/ideas', labelKey: 'Ideas' },
  calendar: { key: 'calendar', route: '/calendar', labelKey: 'Calendar' },
  secondBrain: { key: 'secondBrain', route: '/second-brain', labelKey: 'SecondBrain' },
};

/** First match wins, so the order is part of the rule. */
const BY_NAME: { match: RegExp; key: ToolDestinationKey }[] = [
  { match: /Habit/, key: 'habits' },
  { match: /Category/, key: 'categories' },
  // Before /Task/: createCalendarTask is a task on the calendar, and the tasks page has never
  // heard of it.
  { match: /Calendar/, key: 'calendar' },
  { match: /Task/, key: 'tasks' },
  { match: /Goal/, key: 'goals' },
  { match: /Routine|Schedule/, key: 'routines' },
  { match: /Mood/, key: 'mood' },
  { match: /Study/, key: 'notebook' },
  { match: /Configuration/, key: 'configuration' },
  { match: /QuickNote/, key: 'ideas' },
];

/** The screen a write tool's card links to, or null for a read or a tool with no screen. */
export function toolDestination(tool: string | undefined): ToolDestination | null {
  if (!tool) return null;
  // A read has nothing to go and look at. The renderers already send reads down the chip path;
  // this keeps the function honest on its own, because `getItemMicroTasks` matches /Task/ and
  // would otherwise answer "/tasks" to anyone who asked it directly.
  if (READ_TOOLS.has(tool)) return null;
  // Queued, not done: there is nothing on any page to check yet.
  if (APPROVAL_TOOLS.has(tool)) return null;
  if (SECOND_BRAIN_TOOLS.has(tool)) return SCREENS.secondBrain;
  if (FOCUS_TOOLS.has(tool)) return SCREENS.focus;
  if (ROUTINE_ITEM_TOOLS.has(tool)) return SCREENS.routines;
  const found = BY_NAME.find(({ match }) => match.test(tool));
  return found ? SCREENS[found.key] : null;
}

/** Whether the chat shows this tool as a quiet chip rather than a card. */
export function isReadTool(tool: string | undefined): boolean {
  return !!tool && READ_TOOLS.has(tool);
}

/** Every tool name the apps state an opinion about, for the label guard in the web i18n test. */
export const KNOWN_TOOLS: readonly string[] = [
  ...READ_TOOLS,
  ...ROUTINE_ITEM_TOOLS,
  ...FOCUS_TOOLS,
  ...SECOND_BRAIN_TOOLS,
  ...APPROVAL_TOOLS,
];
