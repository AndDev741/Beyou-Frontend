import { TFunction } from 'i18next';
import type { CardRating, DueCards, FinishReview, Flashcard, ReviewResult } from '@beyou/types/notebook/notebook';
import { call, http, Result } from './result';

/** Flashcards and reviewing them. */

export const getPageCards = (pageId: string, t: TFunction): Promise<Result<Flashcard[]>> =>
    call(() => http().get<Flashcard[]>(`/notebook/pages/${pageId}/cards`), t);

export const createCard = (
    pageId: string,
    card: { front: string; back: string; sourceLabel?: string | null },
    t: TFunction,
): Promise<Result<Flashcard>> => call(() => http().post<Flashcard>(`/notebook/pages/${pageId}/cards`, card), t);

export const updateCard = (
    cardId: string,
    patch: { front?: string; back?: string },
    t: TFunction,
): Promise<Result<Flashcard>> => call(() => http().patch<Flashcard>(`/notebook/cards/${cardId}`, patch), t);

export const deleteCard = (cardId: string, t: TFunction): Promise<Result<void>> =>
    call(() => http().delete<void>(`/notebook/cards/${cardId}`), t);

/**
 * Today's queue: everywhere (archived topics left out), or under one page and what its boards
 * show, pages of other topics included.
 */
export const getDueCards = (scopePageId: string | null, t: TFunction): Promise<Result<DueCards>> =>
    call(() => http().get<DueCards>('/notebook/cards/due',
        scopePageId ? { params: { scopePageId } } : undefined), t);

/**
 * Today's queue for one topic's own pages, and no other topic's: "review just this one". The
 * number the home shows for the topic is the size of this queue. Works on an archived topic too.
 */
export const getTopicDueCards = (topicId: string, t: TFunction): Promise<Result<DueCards>> =>
    call(() => http().get<DueCards>('/notebook/cards/due', { params: { topicId } }), t);

export const reviewCard = (cardId: string, rating: CardRating, t: TFunction): Promise<Result<ReviewResult>> =>
    call(() => http().post<ReviewResult>(`/notebook/cards/${cardId}/review`, { rating }), t);

/** The end of a session: pays today's unpaid reviews, up to the daily cap. */
export const finishReview = (t: TFunction): Promise<Result<FinishReview>> =>
    call(() => http().post<FinishReview>('/notebook/reviews/finish'), t);
