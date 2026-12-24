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

/**
 * beFree, a finance ledger that is its own app. Only an administrator's account is shown it:
 * for everyone else the server leaves the field out and the clients draw nothing.
 */
export type BefreeConnection = {
    connected: boolean;
    /** beFree refused the stored grant: the person has to connect again. */
    needsReconnect: boolean;
    /** The level in effect. */
    level: ConnectionLevel;
    /** What was allowed on beFree's own screen: READ, or READ and ACT. Empty while not connected. */
    granted: ConnectionLevel[];
    connectedAt: string | null;
};

/**
 * Notion, through the MCP server Notion hosts. Only an administrator's account is shown it for
 * now: for everyone else the server leaves the field out and the clients draw nothing.
 */
export type NotionConnection = {
    connected: boolean;
    /** The workspace picked on Notion's screen, as Notion names it. Null when Notion gave none. */
    workspace: string | null;
    /** Notion refused the stored grant: the person has to connect again. */
    needsReconnect: boolean;
    /** The level in effect. */
    level: ConnectionLevel;
    /**
     * Notion's screen has no reading-only choice, so a connected account is always granted
     * READ and ACT and the level is the only limit. Empty while not connected.
     */
    granted: ConnectionLevel[];
    connectedAt: string | null;
};

export type Connections = {
    /** False when the server has no Google client: nothing can be connected. */
    available: boolean;
    google: GoogleConnection;
    /** Null or missing for an account that is not shown beFree. */
    befree?: BefreeConnection | null;
    /** Null or missing for an account that is not shown Notion. */
    notion?: NotionConnection | null;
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

/**
 * `state` of a trip to beFree's consent screen. beFree returns to the address Google returns
 * to, and this prefix is what tells its answer from Google's and from a sign-in's.
 */
export const BEFREE_CONNECT_STATE = 'bfconn.';

/** `state` of a trip to Notion's consent screen, which returns to the same address. */
export const NOTION_CONNECT_STATE = 'ntconn.';

export const APPROVAL_KINDS = [
    'GOOGLE_CALENDAR_EVENT',
    'GMAIL_SEND',
    'CALENDAR_TASK',
    'BEFREE_ACTION',
    'NOTION_ACTION',
] as const;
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

/** One call to a tool of beFree that changes the ledger. */
export type BefreeActionDetail = {
    /** The tool's name at beFree, e.g. `add_transaction`. */
    tool: string;
    /** The tool's name as beFree words it for a person. */
    toolTitle: string;
    /** The change in one line, also the card's title. */
    summary: string;
    /** What the tool is called with, as beFree takes it. Shapes differ per tool. */
    arguments: Record<string, unknown>;
};

/** One call to a tool of Notion that changes the workspace. */
export type NotionActionDetail = {
    /** The tool's name at Notion, e.g. `notion-create-pages`. */
    tool: string;
    /** The tool's name as Notion words it for a person. */
    toolTitle: string;
    /** The change in one line, also the card's title. */
    summary: string;
    /** What the tool is called with, as Notion takes it. Shapes differ per tool and nest. */
    arguments: Record<string, unknown>;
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
    /**
     * Where the result lives once DONE: a Google page, a Notion page, or an app route such as
     * /calendar?date=. Null for mail, for beFree, and for a Notion change that named no page.
     */
    link: string | null;
};

export type Approval =
    | (ApprovalBase & { kind: 'GOOGLE_CALENDAR_EVENT'; detail: GoogleCalendarEventDetail })
    | (ApprovalBase & { kind: 'GMAIL_SEND'; detail: GmailSendDetail })
    | (ApprovalBase & { kind: 'CALENDAR_TASK'; detail: CalendarTaskDetail })
    | (ApprovalBase & { kind: 'BEFREE_ACTION'; detail: BefreeActionDetail })
    | (ApprovalBase & { kind: 'NOTION_ACTION'; detail: NotionActionDetail });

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

/** An outside agent (Claude, ChatGPT, a coding agent) the person let into their Beyou over MCP. */
export type ConnectedAgent = {
    id: string;
    /** What the app calls itself. It proves nothing. */
    app: string;
    /** False: it only reads. */
    write: boolean;
    /** Whether it also reaches the apps connected to Beyou (Google, beFree, Notion). */
    outsideApps: boolean;
    connectedAt: string;
    lastUsedAt: string | null;
};

export type ConnectedAgents = {
    /** What to paste into an agent: this server's MCP address. */
    address: string;
    agents: ConnectedAgent[];
};

/** What the consent page has to say before the person answers. */
export type AgentConsent = {
    app: string;
    /** The host the answer goes to, which is the part to trust. */
    returnsTo: string;
    /** The answer goes to a program on the person's own machine. */
    local: boolean;
    /** The apps connected to Beyou, by name. Empty when there is nothing to ask about. */
    outsideApps: string[];
};

export type AgentDecision = { approve: boolean; write: boolean; outsideApps: boolean };
