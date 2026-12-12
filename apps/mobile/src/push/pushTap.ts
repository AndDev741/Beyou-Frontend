import { openAgentPanelAt } from '../ui/agent/agentPanelBus';
import { PUSH_KIND_NOTE, PUSH_KIND_WAITING, type PushTap } from './pushDevice';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Where a tapped notification leads. Both of the assistant's notifications open its sheet:
 * the note on the conversation it was written in, the reminder on what waits.
 *
 * The payload is read as untrusted. It names a kind and at most a conversation id, and an id
 * that is not shaped like one is dropped, so the worst a forged message does is open the sheet.
 * Returns whether the tap was one of ours.
 */
export function routePushTap(tap: PushTap): boolean {
  const kind = tap.data.kind;
  if (kind === PUSH_KIND_WAITING) {
    openAgentPanelAt({ pane: 'waiting' });
    return true;
  }
  if (kind === PUSH_KIND_NOTE) {
    const chatId = tap.data.chatId;
    openAgentPanelAt(typeof chatId === 'string' && UUID.test(chatId) ? { chatId } : {});
    return true;
  }
  return false;
}
