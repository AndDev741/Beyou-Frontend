import { TFunction } from 'i18next';
import type {
    BookFileUrl,
    BookHighlight,
    BookQuoteRequest,
    BookSearchHit,
    CreateHighlightRequest,
    UpdateHighlightRequest,
} from '@beyou/types/notebook/book';
import type { NotebookPage, NotebookSource } from '@beyou/types/notebook/notebook';
import { call, http, Result } from './result';

/**
 * The book reader: a PDF source whose file the server keeps.
 *
 * The file itself never goes through this client. The reader asks for a signed URL here and
 * hands it to pdf.js, which reads the PDF in ranges straight from the server.
 */

/**
 * A signed link to the PDF, valid for hours. `url` is API-relative: resolve it against the API
 * origin the way profile photos are (each app's `resolvePhotoUrl`).
 */
export const getBookFileUrl = (sourceId: string, t: TFunction): Promise<Result<BookFileUrl>> =>
    call(() => http().get<BookFileUrl>(`/notebook/sources/${sourceId}/file-url`), t);

/**
 * Web only: gives a PDF source added before the server kept files its file, so it can be read.
 * The server then reads the pages it had skipped and fills the missing embeddings, keeping every
 * passage the chat already cited.
 */
export const attachBookFile = (sourceId: string, file: Blob, name: string, t: TFunction): Promise<Result<NotebookSource>> =>
    call(() => {
        const form = new FormData();
        form.append('file', file, name);
        return http().post<NotebookSource>(`/notebook/sources/${sourceId}/file`, form);
    }, t);

/** Runs the reading of a stored book again: pages still missing, then missing embeddings. */
export const completeBook = (sourceId: string, t: TFunction): Promise<Result<NotebookSource>> =>
    call(() => http().post<NotebookSource>(`/notebook/sources/${sourceId}/complete`, {}), t);

/** Where the person stopped. Fire and forget from a debounce. */
export const saveReadingPage = (sourceId: string, page: number, t: TFunction): Promise<Result<void>> =>
    call(() => http().put<void>(`/notebook/sources/${sourceId}/reading`, { page }), t);

/** Search inside one book: passages with their page, in page order. */
export const searchBook = (sourceId: string, query: string, t: TFunction): Promise<Result<BookSearchHit[]>> =>
    call(() => http().get<BookSearchHit[]>(`/notebook/sources/${sourceId}/search`, { params: { q: query } }), t);

export const getHighlights = (sourceId: string, t: TFunction): Promise<Result<BookHighlight[]>> =>
    call(() => http().get<BookHighlight[]>(`/notebook/sources/${sourceId}/highlights`), t);

export const createHighlight = (sourceId: string, request: CreateHighlightRequest, t: TFunction): Promise<Result<BookHighlight>> =>
    call(() => http().post<BookHighlight>(`/notebook/sources/${sourceId}/highlights`, request), t);

export const updateHighlight = (highlightId: string, request: UpdateHighlightRequest, t: TFunction): Promise<Result<BookHighlight>> =>
    call(() => http().patch<BookHighlight>(`/notebook/highlights/${highlightId}`, request), t);

export const deleteHighlight = (highlightId: string, t: TFunction): Promise<Result<void>> =>
    call(() => http().delete<void>(`/notebook/highlights/${highlightId}`), t);

/**
 * Appends a `bookQuote` block to a page on the server. For a page open in the editor, insert the
 * block into the live editor instead, or its next autosave writes this away.
 */
export const appendBookQuote = (pageId: string, bookQuote: BookQuoteRequest, t: TFunction): Promise<Result<NotebookPage>> =>
    call(() => http().post<NotebookPage>(`/notebook/pages/${pageId}/append`, { bookQuote }), t);
