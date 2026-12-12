/**
 * Sample data for the outside-apps tests: connection state, the approval queue and the
 * assistant's home summary, in the shapes of the wire contract
 * (`docs/plans/2026-12-10-001-feat-agent-connections-plan.md` in the workspace root).
 *
 * Jest skips this folder (`testPathIgnorePatterns`), so nothing here is a test.
 */
import type {
  AgentHome,
  Approval,
  Approvals,
  ConnectionLevel,
  Connections,
} from '@beyou/types/connections/connections';

export const notConnected: Connections = {
  available: true,
  google: {
    connected: false,
    account: null,
    needsReconnect: false,
    sources: [
      { source: 'GOOGLE_CALENDAR', level: 'OFF', granted: [] },
      { source: 'GMAIL', level: 'OFF', granted: [] },
    ],
  },
};

export const connected = (
  levels: { calendar?: ConnectionLevel; gmail?: ConnectionLevel } = {},
  extra: Partial<Connections['google']> = {},
): Connections => ({
  available: true,
  google: {
    connected: true,
    account: 'person@gmail.com',
    needsReconnect: false,
    sources: [
      { source: 'GOOGLE_CALENDAR', level: levels.calendar ?? 'READ', granted: ['READ'] },
      { source: 'GMAIL', level: levels.gmail ?? 'READ', granted: ['READ'] },
    ],
    ...extra,
  },
});

export const home = (proactive: Partial<AgentHome['proactive']> = {}, pendingApprovals = 0): AgentHome => ({
  pendingApprovals,
  proactive: {
    available: true,
    enabled: false,
    lastRunAt: null,
    updatesChatId: null,
    unread: false,
    ...proactive,
  },
});

const base = {
  status: 'PENDING' as const,
  reason: 'Your Thursday meeting ends at 17:30.',
  origin: 'CHAT' as const,
  createdAt: '2026-12-10T22:00:00Z',
  expiresAt: '2026-12-11T18:00:00Z',
  decidedAt: null,
  errorKey: null,
  link: null,
};

export const eventApproval = (over: Partial<Approval> = {}): Approval =>
  ({
    ...base,
    id: 'event-1',
    kind: 'GOOGLE_CALENDAR_EVENT',
    title: 'Gym',
    detail: {
      title: 'Gym',
      date: '2026-12-11',
      start: '18:00',
      end: '19:00',
      description: 'Leg day',
      location: 'Main street gym',
    },
    ...over,
  }) as Approval;

export const mailApproval = (over: Partial<Approval> = {}): Approval =>
  ({
    ...base,
    id: 'mail-1',
    kind: 'GMAIL_SEND',
    title: 'Reply to Ana',
    reason: 'Ana asked for the report by Friday.',
    detail: {
      to: ['ana@example.com'],
      subject: 'Re: Report',
      body: 'Hi Ana, the report is attached.',
      replyToMessageId: 'msg-9',
    },
    ...over,
  }) as Approval;

export const taskApproval = (over: Partial<Approval> = {}): Approval =>
  ({
    ...base,
    id: 'task-1',
    kind: 'CALENDAR_TASK',
    title: 'Pay the rent',
    origin: 'PASS',
    detail: { title: 'Pay the rent', date: '2026-12-12', time: '09:00', note: 'The landlord wrote on Tuesday.' },
    ...over,
  }) as Approval;

/** A change to the beFree ledger: one expense, with the arguments beFree's tool takes. */
export const befreeApproval = (over: Partial<Approval> = {}): Approval =>
  ({
    ...base,
    id: 'befree-1',
    kind: 'BEFREE_ACTION',
    title: 'Record lunch: 12.50 EUR',
    reason: 'You said you paid for lunch.',
    detail: {
      tool: 'add_transaction',
      toolTitle: 'Add a transaction',
      summary: 'Record lunch: 12.50 EUR',
      arguments: { amount: -12.5, description: 'Lunch', category: 'Food' },
    },
    ...over,
  }) as Approval;

/** beFree as an administrator's account gets it. `mayChange` is what was allowed on beFree's screen. */
export const befree = (
  level: ConnectionLevel = 'READ',
  over: Partial<NonNullable<Connections['befree']>> = {},
): NonNullable<Connections['befree']> => ({
  connected: true,
  needsReconnect: false,
  level,
  granted: level === 'ACT' ? ['READ', 'ACT'] : ['READ'],
  connectedAt: '2026-12-11T20:00:00Z',
  ...over,
});

/** A change in Notion: one page to create, with the nested arguments Notion's tool takes. */
export const notionApproval = (over: Partial<Approval> = {}): Approval =>
  ({
    ...base,
    id: 'notion-1',
    kind: 'NOTION_ACTION',
    title: 'Create the page Reading notes',
    reason: 'You asked to keep these notes in Notion.',
    detail: {
      tool: 'notion-create-pages',
      toolTitle: 'Create pages',
      summary: 'Create the page Reading notes',
      arguments: {
        parent: { page_id: 'abc123' },
        pages: [{ properties: { title: 'Reading notes' }, content: '# Chapter one\nIt starts slowly.' }],
      },
    },
    ...over,
  }) as Approval;

/** Notion connected. Its own screen has no reading-only choice, so both levels are always granted. */
export const notion = (
  level: ConnectionLevel = 'READ',
  over: Partial<NonNullable<Connections['notion']>> = {},
): NonNullable<Connections['notion']> => ({
  connected: true,
  workspace: "Ana's workspace",
  needsReconnect: false,
  level,
  granted: ['READ', 'ACT'],
  connectedAt: '2026-12-12T15:00:00Z',
  ...over,
});

export const queue = (pending: Approval[] = [], recent: Approval[] = []): Approvals => ({ pending, recent });
