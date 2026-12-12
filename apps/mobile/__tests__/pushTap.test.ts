/**
 * Where a tapped notification leads. The payload comes from outside the app, so it is read as
 * untrusted: a kind, at most a conversation id, and anything else changes nothing.
 */
const mockOpenAt = jest.fn();
jest.mock('../src/ui/agent/agentPanelBus', () => ({
  openAgentPanelAt: (target: unknown) => mockOpenAt(target),
}));
jest.mock('../src/lib/notificationsModule', () => ({ notifications: () => null }));

import { routePushTap } from '../src/push/pushTap';

const CHAT = '3f1c2a44-9b0e-4c57-8a51-0d2f6f6f1a10';

beforeEach(() => mockOpenAt.mockReset());

it('opens what waits for a reminder', () => {
  expect(routePushTap({ id: 'm1', data: { kind: 'APPROVALS_WAITING' } })).toBe(true);
  expect(mockOpenAt).toHaveBeenCalledWith({ pane: 'waiting' });
});

it('opens the conversation the note was written in', () => {
  expect(routePushTap({ id: 'm2', data: { kind: 'ASSISTANT_NOTE', chatId: CHAT } })).toBe(true);
  expect(mockOpenAt).toHaveBeenCalledWith({ chatId: CHAT });
});

it('opens the sheet alone when the note names no conversation', () => {
  expect(routePushTap({ id: 'm3', data: { kind: 'ASSISTANT_NOTE' } })).toBe(true);
  expect(mockOpenAt).toHaveBeenCalledWith({});
});

it('drops a conversation id that is not shaped like one', () => {
  routePushTap({ id: 'm4', data: { kind: 'ASSISTANT_NOTE', chatId: '../../configuration' } });
  expect(mockOpenAt).toHaveBeenCalledWith({});

  routePushTap({ id: 'm5', data: { kind: 'ASSISTANT_NOTE', chatId: 42 } });
  expect(mockOpenAt).toHaveBeenLastCalledWith({});
});

it('reads the extras Firebase adds beside the data', () => {
  // A notification Firebase itself showed hands the app its whole bundle on a tap.
  const data = { kind: 'APPROVALS_WAITING', 'google.message_id': '0:1', 'google.sent_time': 1, from: '1234' };

  expect(routePushTap({ id: '0:1', data })).toBe(true);
  expect(mockOpenAt).toHaveBeenCalledWith({ pane: 'waiting' });
});

it('leaves every other notification alone', () => {
  expect(routePushTap({ id: 'm6', data: {} })).toBe(false);
  expect(routePushTap({ id: 'm7', data: { kind: 'SOMETHING_ELSE', chatId: CHAT } })).toBe(false);
  expect(mockOpenAt).not.toHaveBeenCalled();
});
