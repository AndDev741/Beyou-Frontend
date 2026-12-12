/**
 * What both apps need to say about beFree, the finance ledger an administrator can connect,
 * kept in one place so the web and the phone word a card the same way.
 */

import { notionErrorKey } from './notionRules';

/**
 * The connection errors are shared with Google and their wording names Google. Wherever one is
 * shown for beFree (its block, a card that proposes a change to the ledger) it is said with
 * the key this returns. A key that is beFree's own, or any other, comes back as it is.
 */
const BEFREE_ERROR_KEYS: Record<string, string> = {
  CONNECTION_UNAVAILABLE: 'BEFREE_CONNECTION_UNAVAILABLE',
  CONNECTION_OAUTH_FAILED: 'BEFREE_CONNECTION_OAUTH_FAILED',
  CONNECTION_CONSENT_NEEDED: 'BEFREE_CONNECTION_CONSENT_NEEDED',
  CONNECTION_NOT_CONNECTED: 'BEFREE_CONNECTION_NOT_CONNECTED',
};

export function befreeErrorKey(errorKey: string): string {
  return Object.prototype.hasOwnProperty.call(BEFREE_ERROR_KEYS, errorKey) ? BEFREE_ERROR_KEYS[errorKey] : errorKey;
}

/** The reason an approval carries, said for the app it belongs to. Null when it carries none. */
export function approvalErrorKey(approval: { kind: string; errorKey: string | null }): string | null {
  if (!approval.errorKey) return null;
  if (approval.kind === 'BEFREE_ACTION') return befreeErrorKey(approval.errorKey);
  if (approval.kind === 'NOTION_ACTION') return notionErrorKey(approval.errorKey);
  return approval.errorKey;
}

/** `amount` → "Amount", `due_date` and `dueDate` → "Due date". */
function argumentLabel(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : name;
}

function argumentValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return '';
  }
}

export type BefreeArgumentLine = { name: string; label: string; value: string };

/**
 * The arguments of a proposed change, one line each, as the card lists them.
 *
 * The names and the values are beFree's own and differ per tool, so they are shown as they
 * will be sent: nothing is translated, rounded or given a currency. An approval is for these
 * values. An argument with nothing in it is left out, and anything that is not a plain object
 * (an older server, a damaged row) gives no lines, since the card's title still says what it is.
 */
export function befreeArgumentLines(given: unknown): BefreeArgumentLine[] {
  if (!given || typeof given !== 'object' || Array.isArray(given)) return [];
  const lines: BefreeArgumentLine[] = [];
  for (const [name, raw] of Object.entries(given as Record<string, unknown>)) {
    const value = argumentValue(raw);
    if (value !== '') lines.push({ name, label: argumentLabel(name), value });
  }
  return lines;
}
