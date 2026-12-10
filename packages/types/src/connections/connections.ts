/**
 * Outside apps the assistant may use, and the queue of things it wants to do in them.
 *
 * The wire contract is in the workspace plan `docs/plans/2026-12-10-001-feat-agent-connections-plan.md`.
 * Everything here mirrors a backend enum or record; a value added on the server has to be
 * added here, or the clients show nothing for it.
 */

/** What the assistant may do with one outside source. */
export const CONNECTION_LEVELS = ['OFF', 'READ', 'ACT'] as const;
export type ConnectionLevel = (typeof CONNECTION_LEVELS)[number];

export const GOOGLE_SOURCES = ['GOOGLE_CALENDAR', 'GMAIL'] as const;
export type GoogleSource = (typeof GOOGLE_SOURCES)[number];

export type ConnectionSourceState = {
    source: GoogleSource;
    /** The level in effect. */
    level: ConnectionLevel;
    /** The levels Google has given permission for. A level outside it needs a consent trip. */
    granted: ConnectionLevel[];
};

export type GoogleConnection = {
    connected: boolean;
    /** The Google address, null while not connected. */
    account: string | null;
    /** Google refused the stored grant: the person has to connect again. */
    needsReconnect: boolean;
    sources: ConnectionSourceState[];
};

export type Connections = {
    /** False when the server has no Google client: nothing can be connected. */
    available: boolean;
    google: GoogleConnection;
};

/** Which client starts the consent trip, so the return page knows where to send the person. */
export type ConnectionClient = 'WEB' | 'MOBILE';

export type GoogleConnectRequest = {
    calendar: ConnectionLevel;
    gmail: ConnectionLevel;
    client: ConnectionClient;
};

/** `state` of a consent trip a browser started, and of one the phone app started. */
export const GOOGLE_CONNECT_STATE_WEB = 'gconn.w.';
export const GOOGLE_CONNECT_STATE_MOBILE = 'gconn.m.';
/** Where the web return page hands a phone's consent trip back to the app. */
export const GOOGLE_CONNECT_DEEP_LINK = 'beyou://google-connected';

export const APPROVAL_KINDS = ['GOOGLE_CALENDAR_EVENT', 'GMAIL_SEND', 'CALENDAR_TASK'] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

export const APPROVAL_STATUSES = ['PENDING', 'DONE', 'REJECTED', 'EXPIRED', 'FAILED'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export type GoogleCalendarEventDetail = {
    title: string;
    /** yyyy-MM-dd, on the person's own calendar. */
    date: string;
    /** HH:mm, or null for an event that takes the whole day. */
    start: string | null;
    end: string | null;
    description: string | null;
    location: string | null;
};

export type GmailSendDetail = {
    to: string[];
    subject: string;
    body: string;
    /** The message this one answers, when it is a reply. */
    replyToMessageId: string | null;
};

export type CalendarTaskDetail = {
    title: string;
    date: string;
    time: string | null;
    note: string | null;
};

type ApprovalBase = {
    id: string;
    status: ApprovalStatus;
    /** One short line the server wrote from the detail. */
    title: string;
    /** Why the assistant proposes it. */
    reason: string | null;
    /** Asked for in a conversation, or proposed by the assistant's own pass. */
    origin: 'CHAT' | 'PASS';
    createdAt: string;
    expiresAt: string | null;
    decidedAt: string | null;
    /** An i18n key, set when the status is FAILED. */
    errorKey: string | null;
    /** Where the result lives once DONE: a Google page, or an app route such as /calendar?date=. */
    link: string | null;
};

export type Approval =
    | (ApprovalBase & { kind: 'GOOGLE_CALENDAR_EVENT'; detail: GoogleCalendarEventDetail })
    | (ApprovalBase & { kind: 'GMAIL_SEND'; detail: GmailSendDetail })
    | (ApprovalBase & { kind: 'CALENDAR_TASK'; detail: CalendarTaskDetail });

export type Approvals = {
    pending: Approval[];
    /** Decided in the last seven days, newest first, at most twenty. */
    recent: Approval[];
};

export type AgentProactive = {
    /** False while Google is not connected with something to read, or no model is configured. */
    available: boolean;
    enabled: boolean;
    lastRunAt: string | null;
    /** The conversation the assistant's own notes land in. */
    updatesChatId: string | null;
    /** A note the person has not opened yet. */
    unread: boolean;
};

export type AgentHome = {
    pendingApprovals: number;
    proactive: AgentProactive;
};

export type AgentPassOutcome = 'POSTED' | 'QUIET' | 'UNAVAILABLE';

export type AgentPassResult = {
    outcome: AgentPassOutcome;
    home: AgentHome;
};
