import type { ArchivedTopic, NotebookHome } from '@beyou/types/notebook/notebook';

/**
 * Archived topics, the rules the web and the phone share.
 *
 * An archived topic is put away: the server leaves it out of the home's list, its counts, the
 * general review and Second Brain, and lists it apart (`home.archived`). Opening it still works, its
 * cards can still be reviewed from inside it, and unarchiving brings it all back.
 */

/** The archived list, empty when the server is older than the field. */
export const archivedTopics = (home: Pick<NotebookHome, 'archived'> | null | undefined): ArchivedTopic[] =>
    home?.archived ?? [];

/**
 * Whether the home has nothing at all to show: no topic in use and none archived. With only
 * archived topics, the home is not empty; it shows the archived list and the way to start a new one.
 */
export const homeIsEmpty = (home: Pick<NotebookHome, 'topics' | 'archived'>): boolean =>
    home.topics.length === 0 && archivedTopics(home).length === 0;

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * The message for a refused archive or unarchive. NOTEBOOK_TOPIC_IN_CYCLE names the cycle that plans
 * the topic, which the shared error helper cannot do since it does not read details.
 */
export const topicArchiveError = (
    error: { errorKey?: string; details?: Record<string, string> } | null | undefined,
    t: Translate,
): string => {
    if (error?.errorKey === 'NOTEBOOK_TOPIC_IN_CYCLE') {
        return t('NOTEBOOK_TOPIC_IN_CYCLE', { cycleName: error.details?.cycleName ?? '' });
    }
    if (error?.errorKey) return t(error.errorKey, { defaultValue: t('UnexpectedError') });
    return t('UnexpectedError');
};
