import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BookHighlight, CreateHighlightRequest, UpdateHighlightRequest } from '@beyou/types/notebook/book';
import { createHighlight, deleteHighlight, getHighlights, updateHighlight } from '@beyou/api/notebook';
import { getFriendlyErrorMessage } from '@beyou/api/apiError';
import { notify } from '../../notify';

const byPage = (a: BookHighlight, b: BookHighlight) => a.pageNumber - b.pageNumber || a.createdAt.localeCompare(b.createdAt);

/**
 * The open book's highlights, for the pages (drawn by the reader) and the list sheet. Kept in page
 * order, as the server lists them; every write applies the server's answer in place.
 */
export function useBookHighlights(sourceId: string | undefined) {
  const { t } = useTranslation();
  const [highlights, setHighlights] = useState<BookHighlight[]>([]);

  useEffect(() => {
    setHighlights([]);
    if (!sourceId) return undefined;
    let alive = true;
    void getHighlights(sourceId, t).then((response) => {
      if (!alive) return;
      if (response.success) setHighlights([...response.success].sort(byPage));
      else notify.error(getFriendlyErrorMessage(t, response.error));
    });
    return () => {
      alive = false;
    };
  }, [sourceId]); // eslint-disable-line react-hooks/exhaustive-deps

  const create = useCallback(
    async (request: CreateHighlightRequest): Promise<BookHighlight | null> => {
      if (!sourceId) return null;
      const response = await createHighlight(sourceId, request, t);
      if (response.success) {
        const made = response.success;
        setHighlights((current) => [...current, made].sort(byPage));
        return made;
      }
      notify.error(getFriendlyErrorMessage(t, response.error));
      return null;
    },
    [sourceId, t],
  );

  const update = useCallback(
    async (id: string, request: UpdateHighlightRequest): Promise<boolean> => {
      const response = await updateHighlight(id, request, t);
      if (response.success) {
        const saved = response.success;
        setHighlights((current) => current.map((h) => (h.id === id ? saved : h)));
        return true;
      }
      notify.error(getFriendlyErrorMessage(t, response.error));
      return false;
    },
    [t],
  );

  const remove = useCallback(
    async (id: string): Promise<boolean> => {
      const response = await deleteHighlight(id, t);
      if (response.error) {
        notify.error(getFriendlyErrorMessage(t, response.error));
        return false;
      }
      setHighlights((current) => current.filter((h) => h.id !== id));
      return true;
    },
    [t],
  );

  return { highlights, create, update, remove };
}
