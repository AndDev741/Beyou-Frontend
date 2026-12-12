/**
 * What both apps need to say about Notion, kept in one place so the web and the phone word a
 * card the same way.
 */

/**
 * The connection errors are shared with Google and their wording names Google. Wherever one is
 * shown for Notion (its block, a card that proposes a change in the workspace) it is said with
 * the key this returns. A key that is Notion's own, or any other, comes back as it is.
 */
const NOTION_ERROR_KEYS: Record<string, string> = {
  CONNECTION_UNAVAILABLE: 'NOTION_CONNECTION_UNAVAILABLE',
  CONNECTION_OAUTH_FAILED: 'NOTION_CONNECTION_OAUTH_FAILED',
  CONNECTION_CONSENT_NEEDED: 'NOTION_CONNECTION_CONSENT_NEEDED',
  CONNECTION_NOT_CONNECTED: 'NOTION_CONNECTION_NOT_CONNECTED',
};

export function notionErrorKey(errorKey: string): string {
  return Object.prototype.hasOwnProperty.call(NOTION_ERROR_KEYS, errorKey) ? NOTION_ERROR_KEYS[errorKey] : errorKey;
}

/**
 * The key of the notice under Connected apps. It names what is connected, so it never promises
 * less than what the assistant reads.
 */
export function connectionsPrivacyNoticeKey(befreeConnected: boolean, notionConnected: boolean): string {
  if (befreeConnected) {
    return notionConnected ? 'ConnectionsPrivacyNoticeWithBefreeAndNotion' : 'ConnectionsPrivacyNoticeWithBefree';
  }
  return notionConnected ? 'ConnectionsPrivacyNoticeWithNotion' : 'ConnectionsPrivacyNotice';
}

/** A value this long, or one with a line break in it, is text to read and gets room for it. */
export const NOTION_LONG_VALUE = 140;

/** Past this many lines the card stops spelling every leaf out and lists the arguments whole. */
const MAX_LINES = 40;

/** Deeper than this a value is shown as the JSON it is sent as. */
const MAX_DEPTH = 5;

/** What separates the steps of a nested argument's label: "Pages · Properties · Title". */
const STEP = ' · ';

export type NotionArgumentLine = {
  /** Where the value sits in the arguments, unique on a card: `pages.0.properties.title`. */
  name: string;
  /** The same place said for a person. */
  label: string;
  value: string;
  /** Text to read (a page's content) and not a short value. */
  long: boolean;
};

/**
 * A key Notion's tool defines (`page_id`, `dataSourceUrl`) reads better as words. A key below
 * `properties` is the name the person gave a column in their own database ("Due date", "URL",
 * "date:Due:start"), so anything that is not plainly an identifier is shown untouched.
 */
function keyLabel(key: string): string {
  if (!/^[a-z][a-zA-Z0-9]*(_[a-z0-9]+)*$/.test(key)) return key;
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_+/g, ' ')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const isPlain = (value: unknown): value is string | number | boolean =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';

function asJson(value: unknown): string {
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return '';
  }
}

type Step = { key: string; label: string };

function line(steps: Step[], value: string): NotionArgumentLine {
  return {
    name: steps.map((step) => step.key).join('.'),
    label: steps.map((step) => step.label).join(STEP),
    value,
    long: value.length > NOTION_LONG_VALUE || value.includes('\n'),
  };
}

function walk(value: unknown, steps: Step[], out: NotionArgumentLine[]): void {
  if (value === null || value === undefined) return;
  if (isPlain(value)) {
    const text = typeof value === 'string' ? value.trim() : String(value);
    if (text !== '') out.push(line(steps, text));
    return;
  }
  if (typeof value !== 'object') return;
  if (steps.length >= MAX_DEPTH) {
    const json = asJson(value);
    if (json !== '') out.push(line(steps, json));
    return;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return;
    // A list of short values (tags, ids) reads as one line.
    if (value.every(isPlain)) {
      out.push(line(steps, value.map((item) => String(item).trim()).join(', ')));
      return;
    }
    const last = steps[steps.length - 1];
    value.forEach((item, index) => {
      // One page in `pages` is "Pages"; two are "Pages 1" and "Pages 2".
      const label = value.length === 1 ? last.label : `${last.label} ${index + 1}`;
      walk(item, [...steps.slice(0, -1), { key: `${last.key}.${index}`, label }], out);
    });
    return;
  }
  for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
    walk(inner, [...steps, { key, label: keyLabel(key) }], out);
  }
}

/**
 * The arguments of a proposed change, one line per value, as the card lists them.
 *
 * Notion's tools nest: a page to create sits in `pages[0].properties.title`. Each value gets a
 * line whose label says where it sits, and nothing is translated, shortened or left out,
 * because an approval is for these values. When that would be more than forty lines the card
 * lists each argument whole, as the JSON Notion is sent. An argument with nothing in it gives
 * no line, and anything that is not a plain object (an older server, a damaged row) gives none
 * at all, since the card's title still says what it is.
 */
export function notionArgumentLines(given: unknown): NotionArgumentLine[] {
  if (!given || typeof given !== 'object' || Array.isArray(given)) return [];
  const entries = Object.entries(given as Record<string, unknown>);

  const lines: NotionArgumentLine[] = [];
  for (const [key, value] of entries) walk(value, [{ key, label: keyLabel(key) }], lines);
  if (lines.length <= MAX_LINES) return lines;

  const whole: NotionArgumentLine[] = [];
  for (const [key, value] of entries) {
    if (value === null || value === undefined) continue;
    const text = isPlain(value) ? String(value).trim() : asJson(value);
    if (text !== '') whole.push(line([{ key, label: keyLabel(key) }], text));
  }
  return whole;
}
