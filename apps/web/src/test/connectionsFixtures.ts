import type {
    AgentHome,
    AgentProactive,
    Approval,
    ConnectionLevel,
    Connections,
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
