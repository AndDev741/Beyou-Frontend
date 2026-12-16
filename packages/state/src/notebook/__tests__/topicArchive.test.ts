import { describe, expect, it } from 'vitest';
import type { ArchivedTopic, NotebookHome } from '@beyou/types/notebook/notebook';
import { archivedTopics, homeIsEmpty, topicArchiveError } from '../topicArchive';

const archived = (id: string): ArchivedTopic => ({
  id, title: id, icon: null, progress: { done: 0, total: 1 }, cardsDue: 0, archivedAt: '2026-12-15T10:00:00Z',
});

const home = (topics: number, archivedList?: ArchivedTopic[]): Pick<NotebookHome, 'topics' | 'archived'> => ({
  topics: Array.from({ length: topics }, () => ({}) as NotebookHome['topics'][number]),
  archived: archivedList,
});

/** Echoes the key and the options, so a test sees what reached the translation. */
const t = (key: string, options?: Record<string, unknown>) => (options ? `${key} ${JSON.stringify(options)}` : key);

describe('archived topics', () => {
  it('a server older than the field means none archived', () => {
    expect(archivedTopics(home(1))).toEqual([]);
    expect(archivedTopics(null)).toEqual([]);
  });

  /** With every topic put away, the home still has something to show and must not invite a first topic. */
  it('a home with only archived topics is not empty', () => {
    expect(homeIsEmpty(home(0, [archived('a')]))).toBe(false);
    expect(homeIsEmpty(home(0, []))).toBe(true);
    expect(homeIsEmpty(home(0))).toBe(true);
    expect(homeIsEmpty(home(2, []))).toBe(false);
  });

  it('a refusal over a study cycle names the cycle', () => {
    const message = topicArchiveError(
      { errorKey: 'NOTEBOOK_TOPIC_IN_CYCLE', details: { cycleId: 'c1', cycleName: 'Concurso' } }, t,
    );
    expect(message).toBe('NOTEBOOK_TOPIC_IN_CYCLE {"cycleName":"Concurso"}');
  });

  it('any other refusal reads its own key, and no key reads the generic message', () => {
    expect(topicArchiveError({ errorKey: 'NOTEBOOK_PAGE_NOT_FOUND' }, t)).toBe('NOTEBOOK_PAGE_NOT_FOUND {"defaultValue":"UnexpectedError"}');
    expect(topicArchiveError(null, t)).toBe('UnexpectedError');
  });
});
