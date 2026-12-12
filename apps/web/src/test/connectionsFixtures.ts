import type {
    AgentHome,
    AgentProactive,
    Approval,
    BefreeConnection,
    ConnectionLevel,
    Connections,
    NotionConnection,
} from "@beyou/types/connections/connections";

/**
 * Builders for the outside-apps tests: an approval of each kind, the assistant's home summary
 * and the connected apps, each in its most ordinary state unless a test says otherwise.
 */
const base = {
    status: "PENDING",
    reason: null,
    origin: "CHAT",
    createdAt: "2026-12-10T12:00:00Z",
    expiresAt: null,
    decidedAt: null,
    errorKey: null,
    link: null,
} as const;

export const mailApproval = (over: Partial<Approval> = {}): Approval =>
    ({
        ...base,
        id: "ap-mail",
        kind: "GMAIL_SEND",
        title: "Email to Ana: Thursday",
        reason: "You asked me to confirm Thursday.",
        detail: {
            to: ["ana@example.com"],
            subject: "Thursday",
            body: "Hi Ana, Thursday works for me.",
            replyToMessageId: null,
        },
        ...over,
    }) as Approval;

export const eventApproval = (over: Partial<Approval> = {}): Approval =>
    ({
        ...base,
        id: "ap-event",
        kind: "GOOGLE_CALENDAR_EVENT",
        title: "Dentist",
        detail: {
            title: "Dentist",
            date: "2026-12-11",
            start: "09:00",
            end: "10:00",
            description: null,
            location: "Rua Augusta 100",
        },
        ...over,
    }) as Approval;

export const taskApproval = (over: Partial<Approval> = {}): Approval =>
    ({
        ...base,
        id: "ap-task",
        kind: "CALENDAR_TASK",
        title: "Answer the landlord",
        origin: "PASS",
        detail: { title: "Answer the landlord", date: "2026-12-12", time: null, note: null },
        ...over,
    }) as Approval;

/** A change to the beFree ledger: one expense, with the arguments beFree's tool takes. */
export const befreeApproval = (over: Partial<Approval> = {}): Approval =>
    ({
        ...base,
        id: "ap-befree",
        kind: "BEFREE_ACTION",
        title: "Record lunch: 12.50 EUR",
        reason: "You said you paid for lunch.",
        detail: {
            tool: "add_transaction",
            toolTitle: "Add a transaction",
            summary: "Record lunch: 12.50 EUR",
            arguments: { amount: -12.5, description: "Lunch", category: "Food" },
        },
        ...over,
    }) as Approval;

/** A change in Notion: one page to create, with the nested arguments Notion's tool takes. */
export const notionApproval = (over: Partial<Approval> = {}): Approval =>
    ({
        ...base,
        id: "ap-notion",
        kind: "NOTION_ACTION",
        title: "Create the page Reading notes",
        reason: "You asked to keep these notes in Notion.",
        detail: {
            tool: "notion-create-pages",
            toolTitle: "Create pages",
            summary: "Create the page Reading notes",
            arguments: {
                parent: { page_id: "abc123" },
                pages: [{ properties: { title: "Reading notes" }, content: "# Chapter one\nIt starts slowly." }],
            },
        },
        ...over,
    }) as Approval;

export const homeOf = (pendingApprovals = 0, proactive: Partial<AgentProactive> = {}): AgentHome => ({
    pendingApprovals,
    proactive: { available: true, enabled: false, lastRunAt: null, updatesChatId: null, unread: false, ...proactive },
});

/** A server that can connect Google, with nobody connected yet. */
export const notConnected = (available = true): Connections => ({
    available,
    google: { connected: false, account: null, needsReconnect: false, sources: [] },
});

/** Connected with the given levels. `granted` is what Google was asked for along the way. */
export const connectedWith = (
    calendar: ConnectionLevel,
    gmail: ConnectionLevel,
    over: Partial<Connections["google"]> = {},
): Connections => ({
    available: true,
    google: {
        connected: true,
        account: "ana@example.com",
        needsReconnect: false,
        sources: [
            { source: "GOOGLE_CALENDAR", level: calendar, granted: calendar === "ACT" ? ["READ", "ACT"] : ["READ"] },
            { source: "GMAIL", level: gmail, granted: gmail === "ACT" ? ["READ", "ACT"] : ["READ"] },
        ],
        ...over,
    },
});

/** beFree as the server shows it to an administrator who has not connected it. */
export const befreeOffered = (): BefreeConnection => ({
    connected: false,
    needsReconnect: false,
    level: "OFF",
    granted: [],
    connectedAt: null,
});

/** beFree connected. `mayChange` is what was allowed on beFree's own screen. */
export const befreeAt = (
    level: ConnectionLevel,
    mayChange = level === "ACT",
    over: Partial<BefreeConnection> = {},
): BefreeConnection => ({
    connected: true,
    needsReconnect: false,
    level,
    granted: mayChange ? ["READ", "ACT"] : ["READ"],
    connectedAt: "2026-12-11T20:00:00Z",
    ...over,
});

/** The same page with beFree on it, as an administrator's account gets it. */
export const withBefree = (connections: Connections, befree: BefreeConnection): Connections => ({
    ...connections,
    befree,
});

/** Notion as the server shows it to an account that has not connected it. */
export const notionOffered = (): NotionConnection => ({
    connected: false,
    workspace: null,
    needsReconnect: false,
    level: "OFF",
    granted: [],
    connectedAt: null,
});

/** Notion connected. Its screen has no reading-only choice, so both levels are always granted. */
export const notionAt = (level: ConnectionLevel, over: Partial<NotionConnection> = {}): NotionConnection => ({
    connected: true,
    workspace: "Ana's workspace",
    needsReconnect: false,
    level,
    granted: ["READ", "ACT"],
    connectedAt: "2026-12-12T15:00:00Z",
    ...over,
});

/** The same page with Notion on it. */
export const withNotion = (connections: Connections, notion: NotionConnection): Connections => ({
    ...connections,
    notion,
});
