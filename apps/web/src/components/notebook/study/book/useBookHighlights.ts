import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import type { BookHighlight, CreateHighlightRequest, UpdateHighlightRequest } from "@beyou/types/notebook/book";
import { createHighlight, deleteHighlight, getHighlights, updateHighlight } from "@beyou/api/notebook";
import { getFriendlyErrorMessage } from "@beyou/api/apiError";

const byPage = (a: BookHighlight, b: BookHighlight) => a.pageNumber - b.pageNumber || a.createdAt.localeCompare(b.createdAt);

/**
 * The highlights of the open book, shared by the reader (drawn on the pages) and the Highlights
 * tab beside it. Kept in page order, the order the server lists them in.
 */
export function useBookHighlights(sourceId: string | null) {
    const { t } = useTranslation();
    const [highlights, setHighlights] = useState<BookHighlight[]>([]);

    useEffect(() => {
        setHighlights([]);
        if (!sourceId) return undefined;
        let alive = true;
        getHighlights(sourceId, t).then((response) => {
            if (!alive) return;
            if (response.success) setHighlights([...response.success].sort(byPage));
            else toast.error(getFriendlyErrorMessage(t, response.error));
        });
        return () => {
            alive = false;
        };
    }, [sourceId, t]);

    const create = useCallback(async (request: CreateHighlightRequest): Promise<BookHighlight | null> => {
        if (!sourceId) return null;
        const response = await createHighlight(sourceId, request, t);
        if (response.success) {
            const made = response.success;
            setHighlights((current) => [...current, made].sort(byPage));
            return made;
        }
        toast.error(getFriendlyErrorMessage(t, response.error));
        return null;
    }, [sourceId, t]);

    const update = useCallback(async (id: string, request: UpdateHighlightRequest): Promise<boolean> => {
        const response = await updateHighlight(id, request, t);
        if (response.success) {
            const saved = response.success;
            setHighlights((current) => current.map((h) => (h.id === id ? saved : h)));
            return true;
        }
        toast.error(getFriendlyErrorMessage(t, response.error));
        return false;
    }, [t]);

    const remove = useCallback(async (id: string): Promise<boolean> => {
        const response = await deleteHighlight(id, t);
        if (response.error) {
            toast.error(getFriendlyErrorMessage(t, response.error));
            return false;
        }
        setHighlights((current) => current.filter((h) => h.id !== id));
        return true;
    }, [t]);

    return { highlights, create, update, remove };
}
