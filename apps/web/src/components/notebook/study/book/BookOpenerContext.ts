import { createContext, useContext } from "react";

/**
 * Lets anything that shows a citation open the cited book at its page, without knowing where it
 * is mounted. The study room provides it; the chat, the studio's outputs and "Explain" inside the
 * room's notes pick it up. Outside the room there is no provider and citations stay as they were.
 */
export type BookOpener = {
    /** Whether the source can be opened in the reader (a PDF whose file the server kept). */
    canOpen: (sourceId: string | null | undefined) => boolean;
    open: (target: { sourceId: string; page: number; flashText?: string }) => void;
};

export const BookOpenerContext = createContext<BookOpener | null>(null);

export const useBookOpener = (): BookOpener | null => useContext(BookOpenerContext);
