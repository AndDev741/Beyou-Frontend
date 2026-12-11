import { describe, expect, it } from 'vitest';
import { approvalErrorKey, befreeArgumentLines, befreeErrorKey } from '../befreeRules';

describe('befreeErrorKey', () => {
  it('says the shared connection errors in beFree words', () => {
    expect(befreeErrorKey('CONNECTION_NOT_CONNECTED')).toBe('BEFREE_CONNECTION_NOT_CONNECTED');
    expect(befreeErrorKey('CONNECTION_CONSENT_NEEDED')).toBe('BEFREE_CONNECTION_CONSENT_NEEDED');
    expect(befreeErrorKey('CONNECTION_OAUTH_FAILED')).toBe('BEFREE_CONNECTION_OAUTH_FAILED');
    expect(befreeErrorKey('CONNECTION_UNAVAILABLE')).toBe('BEFREE_CONNECTION_UNAVAILABLE');
  });

  it('leaves every other key alone, the ones beFree owns and the ones an object inherits', () => {
    expect(befreeErrorKey('BEFREE_UNREACHABLE')).toBe('BEFREE_UNREACHABLE');
    expect(befreeErrorKey('CONNECTION_TICKET_INVALID')).toBe('CONNECTION_TICKET_INVALID');
    expect(befreeErrorKey('APPROVAL_CLOSED')).toBe('APPROVAL_CLOSED');
    expect(befreeErrorKey('toString')).toBe('toString');
  });
});

describe('approvalErrorKey', () => {
  it('rewords the key only on a card that belongs to beFree', () => {
    expect(approvalErrorKey({ kind: 'BEFREE_ACTION', errorKey: 'CONNECTION_NOT_CONNECTED' })).toBe(
      'BEFREE_CONNECTION_NOT_CONNECTED',
    );
    expect(approvalErrorKey({ kind: 'GMAIL_SEND', errorKey: 'CONNECTION_NOT_CONNECTED' })).toBe(
      'CONNECTION_NOT_CONNECTED',
    );
    expect(approvalErrorKey({ kind: 'BEFREE_ACTION', errorKey: null })).toBeNull();
  });
});

describe('befreeArgumentLines', () => {
  it('lists the arguments in the order they came, with the values as they will be sent', () => {
    expect(
      befreeArgumentLines({ amount: -12.5, description: ' Lunch ', category: 'Food', recurring: false }),
    ).toEqual([
      { name: 'amount', label: 'Amount', value: '-12.5' },
      { name: 'description', label: 'Description', value: 'Lunch' },
      { name: 'category', label: 'Category', value: 'Food' },
      { name: 'recurring', label: 'Recurring', value: 'false' },
    ]);
  });

  it('reads snake case and camel case names as words', () => {
    expect(befreeArgumentLines({ due_date: '2026-12-31', goalId: 7 }).map((line) => line.label)).toEqual([
      'Due date',
      'Goal id',
    ]);
  });

  it('leaves out an argument with nothing in it and keeps a zero', () => {
    expect(befreeArgumentLines({ note: '', date: null, tags: undefined, amount: 0 })).toEqual([
      { name: 'amount', label: 'Amount', value: '0' },
    ]);
  });

  it('writes a nested value out in full', () => {
    expect(befreeArgumentLines({ split: [{ who: 'Ana', amount: 5 }] })[0].value).toBe('[{"who":"Ana","amount":5}]');
  });

  it('gives no lines for anything that is not a plain object', () => {
    expect(befreeArgumentLines(null)).toEqual([]);
    expect(befreeArgumentLines(undefined)).toEqual([]);
    expect(befreeArgumentLines('amount=5')).toEqual([]);
    expect(befreeArgumentLines([1, 2])).toEqual([]);
  });
});
