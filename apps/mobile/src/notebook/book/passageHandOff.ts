import { useSyncExternalStore } from 'react';
import type { PassageRef } from '@beyou/types/notebook/book';

/**
 * A passage on its way from the reader to the study room's chat.
 *
 * "Ask" in the reader closes it and lands on the room's Chat tab with the passage attached; a quick
 * action lands there and sends at once. The passage is up to 4000 characters of quote, too much for
 * route params (strings in a URL, kept in the navigation state and in deep links), and the room is
 * usually already mounted under the reader, where new params would not reach a mounted screen
 * without a remount. So it goes through this one-slot store instead: the reader puts the passage
 * here and goes back; the room, mounted or mounting, reads the slot for its page, switches to the
 * chat and takes it. Taking empties the slot, so a passage is used once. The nonce tells two
 * hand-offs of the same quote apart.
 */
export type PassageHandOff = {
  pageId: string;
  passage: PassageRef;
  /** A quick action's message: sent at once with the passage. Absent for "Ask", which attaches only. */
  message?: string;
  nonce: number;
};

let slot: PassageHandOff | null = null;
let counter = 0;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

export function handOffPassage(pageId: string, passage: PassageRef, message?: string): void {
  counter += 1;
  slot = { pageId, passage, message, nonce: counter };
  emit();
}

/** Empties the slot once the room has the passage, unless a newer hand-off took its place. */
export function takePassage(nonce: number): void {
  if (slot?.nonce !== nonce) return;
  slot = null;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The hand-off waiting for this page's room, or null. */
export function usePassageHandOff(pageId: string | undefined): PassageHandOff | null {
  const current = useSyncExternalStore(subscribe, () => slot, () => slot);
  return current && current.pageId === pageId ? current : null;
}
