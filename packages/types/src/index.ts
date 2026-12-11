// AI types

// Agent chat types
export * from './agent/chatType';

// Onboarding types
export * from './onboarding/suggestions';

// Calendar types
export * from './calendar/calendar';

// Ideas board (quick notes) types
export * from './quickNote/quickNote';
export * from './secondBrain/secondBrain';

// Daily Briefing types
export * from './briefing/briefing';

// Check-day history types
export * from './checkday/checkHistory';

// Category types
export type { default as category } from './category/categoryType';
export type { default as categoryGeneratedByAi } from './category/categoryGeneratedByAiType';
export * from './category/CategoryMiniDTO';

// Goals types
export * from './goals/editGoalType';
export * from './goals/goalType';

// Habit types
export * from './habit/editHabitType';
export * from './habit/habitType';

// RefreshUI types
export * from './refreshUi/refreshUi.type';

// Routine types
export * from './routine/itemGroupToCheck';
export * from './routine/itemGroupToSkip';
export * from './routine/routineItem';
export * from './routine/routineSection';
export * from './routine/routine';
export * from './routine/snapshot';

// Schedule types
export * from './schedule/schedule';
export * from './schedule/weekDay';

// Tasks types
export * from './tasks/taskType';

// User types
export * from './user/EditUser';
export * from './user/UserType';
export * from './connections/connections';
