import { describe, expect, it } from 'vitest';
import { approvalErrorKey } from '../befreeRules';
import { connectionsPrivacyNoticeKey, notionArgumentLines, notionErrorKey, NOTION_LONG_VALUE } from '../notionRules';

describe('notionErrorKey', () => {
  it('says the shared connection errors in Notion words', () => {
    expect(notionErrorKey('CONNECTION_NOT_CONNECTED')).toBe('NOTION_CONNECTION_NOT_CONNECTED');
    expect(notionErrorKey('CONNECTION_CONSENT_NEEDED')).toBe('NOTION_CONNECTION_CONSENT_NEEDED');
    expect(notionErrorKey('CONNECTION_OAUTH_FAILED')).toBe('NOTION_CONNECTION_OAUTH_FAILED');
    expect(notionErrorKey('CONNECTION_UNAVAILABLE')).toBe('NOTION_CONNECTION_UNAVAILABLE');
  });

  it('leaves every other key alone, the ones Notion owns and the ones an object inherits', () => {
    expect(notionErrorKey('NOTION_UNREACHABLE')).toBe('NOTION_UNREACHABLE');
    expect(notionErrorKey('CONNECTION_TICKET_INVALID')).toBe('CONNECTION_TICKET_INVALID');
    expect(notionErrorKey('toString')).toBe('toString');
  });

  it('is what a Notion card says its reason with, and only a Notion card', () => {
    expect(approvalErrorKey({ kind: 'NOTION_ACTION', errorKey: 'CONNECTION_CONSENT_NEEDED' })).toBe(
      'NOTION_CONNECTION_CONSENT_NEEDED',
    );
    expect(approvalErrorKey({ kind: 'BEFREE_ACTION', errorKey: 'CONNECTION_CONSENT_NEEDED' })).toBe(
      'BEFREE_CONNECTION_CONSENT_NEEDED',
    );
    expect(approvalErrorKey({ kind: 'NOTION_ACTION', errorKey: 'NOTION_REQUEST_FAILED' })).toBe('NOTION_REQUEST_FAILED');
    expect(approvalErrorKey({ kind: 'NOTION_ACTION', errorKey: null })).toBeNull();
  });
});

describe('connectionsPrivacyNoticeKey', () => {
  it('names what is connected', () => {
    expect(connectionsPrivacyNoticeKey(false, false)).toBe('ConnectionsPrivacyNotice');
    expect(connectionsPrivacyNoticeKey(true, false)).toBe('ConnectionsPrivacyNoticeWithBefree');
    expect(connectionsPrivacyNoticeKey(false, true)).toBe('ConnectionsPrivacyNoticeWithNotion');
    expect(connectionsPrivacyNoticeKey(true, true)).toBe('ConnectionsPrivacyNoticeWithBefreeAndNotion');
  });
});

describe('notionArgumentLines', () => {
  it('gives every value a line that says where it sits', () => {
    const lines = notionArgumentLines({
      parent: { page_id: 'abc123' },
      pages: [{ properties: { title: 'Reading notes' }, content: '# Chapter one\nIt starts slowly.' }],
    });

    expect(lines).toEqual([
      { name: 'parent.page_id', label: 'Parent · Page id', value: 'abc123', long: false },
      { name: 'pages.0.properties.title', label: 'Pages · Properties · Title', value: 'Reading notes', long: false },
      { name: 'pages.0.content', label: 'Pages · Content', value: '# Chapter one\nIt starts slowly.', long: true },
    ]);
  });

  it('numbers the items of a list that has more than one', () => {
    const labels = notionArgumentLines({ pages: [{ content: 'one' }, { content: 'two' }] }).map((line) => line.label);

    expect(labels).toEqual(['Pages 1 · Content', 'Pages 2 · Content']);
  });

  it("keeps a database column's own name as the person wrote it", () => {
    const labels = notionArgumentLines({
      properties: { 'Due date': '2026-12-31', URL: 'https://example.org', 'date:Due:start': '2026-12-31', dataSourceUrl: 'x' },
    }).map((line) => line.label);

    expect(labels).toEqual([
      'Properties · Due date',
      'Properties · URL',
      'Properties · date:Due:start',
      'Properties · Data source url',
    ]);
  });

  it('reads a list of short values as one line', () => {
    expect(notionArgumentLines({ tags: ['book', 'fiction'], counts: [1, 2] })).toEqual([
      { name: 'tags', label: 'Tags', value: 'book, fiction', long: false },
      { name: 'counts', label: 'Counts', value: '1, 2', long: false },
    ]);
  });

  it('leaves out what has nothing in it and keeps a zero and a false', () => {
    expect(
      notionArgumentLines({ note: ' ', icon: null, cover: undefined, list: [], empty: {}, position: 0, archived: false }),
    ).toEqual([
      { name: 'position', label: 'Position', value: '0', long: false },
      { name: 'archived', label: 'Archived', value: 'false', long: false },
    ]);
  });

  it('marks a value as text to read once it is long or has a line break', () => {
    const short = 'a'.repeat(NOTION_LONG_VALUE);
    const lines = notionArgumentLines({ short, long: `${short}a`, broken: 'one\ntwo' });

    expect(lines.map((line) => line.long)).toEqual([false, true, true]);
  });

  it('writes a value nested deeper than five steps as the JSON it is sent as', () => {
    const lines = notionArgumentLines({ a: { b: { c: { d: { e: { f: 1 } } } } } });

    expect(lines).toEqual([{ name: 'a.b.c.d.e', label: 'A · B · C · D · E', value: '{"f":1}', long: false }]);
  });

  it('lists each argument whole when there would be more than forty lines, and drops none', () => {
    const rows = Array.from({ length: 41 }, (_, index) => ({ name: `row ${index}` }));
    const lines = notionArgumentLines({ rows, database_id: 'db1' });

    expect(lines.map((line) => line.name)).toEqual(['rows', 'database_id']);
    expect(lines[0].value).toBe(JSON.stringify(rows));
    expect(lines[0].long).toBe(true);
    expect(lines[1]).toEqual({ name: 'database_id', label: 'Database id', value: 'db1', long: false });
  });

  it('gives no lines for anything that is not a plain object', () => {
    expect(notionArgumentLines(null)).toEqual([]);
    expect(notionArgumentLines(undefined)).toEqual([]);
    expect(notionArgumentLines('title=Notes')).toEqual([]);
    expect(notionArgumentLines([1, 2])).toEqual([]);
  });
});
