/**
 * One thing the assistant wants to do outside Beyou, and the yes or no it waits for.
 *
 * The card is the only place an email leaves or an event lands, so what it says and when its
 * buttons work is pinned here: who a mail goes to is on show before any tap, the text of it
 * is one tap away, an approval that was held back says why and can still be answered, Approve
 * cannot run twice however fast it is tapped, and an ended approval says how it ended.
 *
 * Boundary mocked: the connections API and notify.
 */
jest.mock('@beyou/api/connections/connectionsApi');
jest.mock('../src/notify', () => ({
  notify: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() },
}));

import { Linking, Text } from 'react-native';
import { Provider } from 'react-redux';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import {
  approveApproval,
  getAgentHome,
  getApprovals,
  rejectApproval,
} from '@beyou/api/connections/connectionsApi';
import type { Approval } from '@beyou/types/connections/connections';
import i18n from '../src/i18n';
import { notify } from '../src/notify';
import { makeStore } from '../src/store';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import ApprovalCard, { ApprovalInline } from '../src/connections/ApprovalCard';
import { inboxLoaded } from '../src/connections/connectionsSlice';
import {
  befreeApproval,
  eventApproval,
  home,
  mailApproval,
  notionApproval,
  queue,
  taskApproval,
} from './fixtures/connections';

const approve = approveApproval as jest.Mock;
const reject = rejectApproval as jest.Mock;
const approvals = getApprovals as jest.Mock;

let store: ReturnType<typeof makeStore>;
const onInternalLink = jest.fn();

const renderCard = async (approval: Approval) =>
  render(
    <Provider store={store}>
      <BeyouThemeProvider>
        <ApprovalCard approval={approval} onInternalLink={onInternalLink} />
      </BeyouThemeProvider>
    </Provider>,
  );

/** The card as the chat draws it: by id, with whatever the queue says about it right now. */
const renderLive = async (approvalId: string) =>
  render(
    <Provider store={store}>
      <BeyouThemeProvider>
        <ApprovalInline approvalId={approvalId} fallback={<Text>the chip</Text>} onInternalLink={onInternalLink} />
      </BeyouThemeProvider>
    </Provider>,
  );

const press = async (testID: string) => {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
};

/**
 * The press handler React holds for a control right now. `fireEvent.press` renders between
 * two presses, and a double tap on a phone does not: both land on the same handler.
 */
const pressHandler = (testID: string): (() => void) => {
  let fiber = (screen.getByTestId(testID) as unknown as { unstable_fiber: any }).unstable_fiber;
  while (fiber && typeof fiber.memoizedProps?.onPress !== 'function') fiber = fiber.return;
  return fiber.memoizedProps.onPress;
};

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
  store = makeStore();
  store.dispatch(inboxLoaded({ approvals: queue([eventApproval(), mailApproval()]), home: home({}, 2) }));
  approvals.mockResolvedValue({ success: queue([eventApproval(), mailApproval()]) });
  (getAgentHome as jest.Mock).mockResolvedValue({ success: home({}, 2) });
});

describe('a waiting approval', () => {
  it('says what it is, what it will do and why, with both answers on offer', async () => {
    await renderCard(eventApproval());

    const card = screen.getByTestId('approval-card-event-1');
    expect(card).toHaveTextContent(/Google Calendar event/);
    expect(card).toHaveTextContent(/Gym/);
    expect(card).toHaveTextContent(/When: .*11.* · 18:00–19:00/);
    expect(card).toHaveTextContent(/Why: Your Thursday meeting ends at 17:30\./);
    expect(card).toHaveTextContent(/Waits until/);
    expect(screen.getByTestId('approval-approve')).toBeEnabled();
    expect(screen.getByTestId('approval-reject')).toBeEnabled();
    // "Waiting" is what the two buttons already say.
    expect(screen.queryByTestId('approval-status')).toBeNull();
    expect(screen.queryByTestId('approval-error')).toBeNull();
  });

  it('opens the place and the note of an event on a tap', async () => {
    await renderCard(eventApproval());
    expect(screen.queryByTestId('approval-details')).toBeNull();

    await press('approval-details-toggle');

    expect(screen.getByTestId('approval-details')).toHaveTextContent(/Where: Main street gym/);
    expect(screen.getByTestId('approval-details')).toHaveTextContent(/Note: Leg day/);
    expect(screen.getByText('Hide details')).toBeTruthy();

    await press('approval-details-toggle');
    expect(screen.queryByTestId('approval-details')).toBeNull();
  });

  it('offers no toggle when there is nothing more to show', async () => {
    await renderCard(eventApproval({ detail: { title: 'Gym', date: '2026-12-11', start: null, end: null, description: null, location: null } } as Partial<Approval>));

    expect(screen.getByTestId('approval-card-event-1')).toHaveTextContent(/All day/);
    expect(screen.queryByTestId('approval-details-toggle')).toBeNull();
  });

  it('shows who an email goes to before any tap, and its text one tap away', async () => {
    await renderCard(mailApproval());

    const card = screen.getByTestId('approval-card-mail-1');
    expect(card).toHaveTextContent(/To: ana@example\.com/);
    expect(card).toHaveTextContent(/Subject: Re: Report/);
    expect(screen.queryByTestId('approval-body')).toBeNull();

    await press('approval-details-toggle');

    expect(screen.getByTestId('approval-body')).toHaveTextContent('Hi Ana, the report is attached.');
    expect(screen.getByText('A reply in a conversation you already have')).toBeTruthy();
    expect(screen.getByText('Hide the message')).toBeTruthy();
  });

  it('draws a Beyou calendar task, and says when it was proposed in the person\'s absence', async () => {
    await renderCard(taskApproval());

    const card = screen.getByTestId('approval-card-task-1');
    expect(card).toHaveTextContent(/Beyou calendar task/);
    expect(card).toHaveTextContent(/When: .*12.* · 09:00/);
    expect(card).toHaveTextContent(/Proposed while you were away/);
  });

  it('writes the date in the language of the app', async () => {
    await i18n.changeLanguage('pt');

    const view = await renderCard(eventApproval());

    expect(screen.getByTestId('approval-card-event-1')).toHaveTextContent(/Quando: .*dez/i);
    expect(screen.getByText('Aprovar')).toBeTruthy();
    await view.unmount();
    await i18n.changeLanguage('en');
  });

  it('survives a kind and a detail this build has never seen', async () => {
    await renderCard({ ...eventApproval(), kind: 'SOMETHING_NEW', detail: null } as unknown as Approval);

    expect(screen.getByTestId('approval-card-event-1')).toHaveTextContent(/Gym/);
    expect(screen.getByTestId('approval-approve')).toBeEnabled();
  });
});

describe('approved, and held back', () => {
  it.each([
    ['CONNECTION_NOT_CONNECTED', "Google isn't connected. Connect it first."],
    ['CONNECTION_CONSENT_NEEDED', "Google hasn't given Beyou permission for this yet. Connect again to allow it."],
    ['GOOGLE_API_DISABLED', "Google turned this down because that service isn't switched on for Beyou yet. That one is on us to fix."],
  ])('says why (%s) and keeps both answers', async (errorKey, sentence) => {
    await renderCard(eventApproval({ errorKey }));

    expect(screen.getByTestId('approval-error')).toHaveTextContent(`Nothing was done yet. ${sentence}`);
    expect(screen.getByTestId('approval-approve')).toBeEnabled();
    expect(screen.getByTestId('approval-reject')).toBeEnabled();
    expect(screen.queryByTestId('approval-status')).toBeNull();
  });

  it('never shows a key the locale files do not carry', async () => {
    await renderCard(eventApproval({ errorKey: 'SOMETHING_NEW' }));

    expect(screen.getByTestId('approval-error')).not.toHaveTextContent(/SOMETHING_NEW/);
  });

  it('lands in that state when Approve comes back still waiting, with no toast', async () => {
    approve.mockResolvedValue({ success: eventApproval({ errorKey: 'CONNECTION_CONSENT_NEEDED' }) });
    await renderLive('event-1');

    await press('approval-approve');

    await waitFor(() => expect(screen.getByTestId('approval-error')).toHaveTextContent(/Connect again to allow it\./));
    expect(screen.getByTestId('approval-approve')).toBeEnabled();
    expect(screen.getByTestId('approval-reject')).toBeEnabled();
    expect(notify.success).not.toHaveBeenCalled();
    expect(notify.error).not.toHaveBeenCalled();

    // And it can be approved again once the reason is gone.
    approve.mockResolvedValue({ success: eventApproval({ status: 'DONE', link: 'https://calendar.google.com/x' }) });
    await press('approval-approve');
    await waitFor(() => expect(screen.getByTestId('approval-status')).toHaveTextContent('Done'));
    expect(approve).toHaveBeenCalledTimes(2);
  });
});

describe('answering', () => {
  it('approves once however fast the button is tapped, and shows it is working', async () => {
    let answer: (value: unknown) => void = () => {};
    approve.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await renderLive('event-1');

    // Two taps before the first one has rendered anything: the state that greys the button
    // out is not there yet, and the action must still run once.
    const tap = pressHandler('approval-approve');
    await act(async () => {
      tap();
      tap();
    });
    // And later taps, on either button, while the answer is still out.
    await press('approval-approve');
    await press('approval-reject');

    expect(approve).toHaveBeenCalledTimes(1);
    expect(approve).toHaveBeenCalledWith('event-1', expect.anything());
    expect(reject).not.toHaveBeenCalled();
    expect(screen.getByTestId('approval-working')).toHaveTextContent('One moment…');
    expect(screen.getByTestId('approval-approve')).toBeDisabled();
    expect(screen.getByTestId('approval-reject')).toBeDisabled();

    await act(async () => {
      answer({ success: eventApproval({ status: 'DONE', link: 'https://calendar.google.com/event?eid=1' }) });
    });

    await waitFor(() => expect(screen.getByTestId('approval-status')).toHaveTextContent('Done'));
    expect(screen.queryByTestId('approval-approve')).toBeNull();
    expect(notify.success).toHaveBeenCalledWith('Done.');
  });

  it('rejects, and says nothing was done', async () => {
    reject.mockResolvedValue({ success: mailApproval({ status: 'REJECTED' }) });
    await renderLive('mail-1');

    await press('approval-reject');

    await waitFor(() => expect(screen.getByTestId('approval-status')).toHaveTextContent('Rejected'));
    expect(reject).toHaveBeenCalledWith('mail-1', expect.anything());
    expect(approve).not.toHaveBeenCalled();
    expect(notify.info).toHaveBeenCalledWith('Rejected. Nothing was done.');
    expect(screen.queryByTestId('approval-reject')).toBeNull();
  });

  it('puts a refusal by the server in words and leaves the buttons for another try', async () => {
    approve.mockResolvedValue({ error: { errorKey: 'APPROVAL_CLOSED' } });
    await renderLive('event-1');

    await press('approval-approve');

    await waitFor(() => expect(notify.error).toHaveBeenCalledWith('That one was already decided.'));
    expect(screen.getByTestId('approval-approve')).toBeEnabled();
  });

  it('shows a failed approval as final, with the reason, and no toast over it', async () => {
    approve.mockResolvedValue({ success: eventApproval({ status: 'FAILED', errorKey: 'GOOGLE_REQUEST_FAILED' }) });
    await renderLive('event-1');

    await press('approval-approve');

    await waitFor(() => expect(screen.getByTestId('approval-status')).toHaveTextContent('Failed'));
    expect(screen.getByTestId('approval-error')).toHaveTextContent(
      "You approved it, but it didn't go through. Google didn't answer the way it should. Try again in a moment.",
    );
    expect(screen.queryByTestId('approval-approve')).toBeNull();
    expect(screen.queryByTestId('approval-reject')).toBeNull();
    expect(notify.success).not.toHaveBeenCalled();
    expect(notify.error).not.toHaveBeenCalled();
  });
});

describe('an approval that ended', () => {
  it('done on Google: a link that leaves the app', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await renderCard(eventApproval({ status: 'DONE', link: 'https://calendar.google.com/event?eid=1' }));

    expect(screen.getByTestId('approval-status')).toHaveTextContent('Done');
    expect(screen.getByText('Open in Google Calendar')).toBeTruthy();
    await press('approval-link');

    expect(open).toHaveBeenCalledWith('https://calendar.google.com/event?eid=1');
    expect(onInternalLink).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it('done in Beyou: a link that stays in the app', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await renderCard(taskApproval({ status: 'DONE', link: '/calendar?date=2026-12-12' }));

    expect(screen.getByText('Open in your calendar')).toBeTruthy();
    await press('approval-link');

    expect(onInternalLink).toHaveBeenCalledWith('/calendar?date=2026-12-12');
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it.each(['javascript:alert(1)', 'beyou://somewhere', 'calendar.google.com/x'])(
    'draws no link for %s',
    async (link) => {
      await renderCard(eventApproval({ status: 'DONE', link }));

      expect(screen.getByTestId('approval-status')).toHaveTextContent('Done');
      expect(screen.queryByTestId('approval-link')).toBeNull();
    },
  );

  it('done with nothing to open (a sent email) draws no link', async () => {
    await renderCard(mailApproval({ status: 'DONE' }));

    expect(screen.getByTestId('approval-status')).toHaveTextContent('Done');
    expect(screen.queryByTestId('approval-link')).toBeNull();
    expect(screen.queryByTestId('approval-approve')).toBeNull();
  });

  it('rejected', async () => {
    await renderCard(mailApproval({ status: 'REJECTED' }));

    expect(screen.getByTestId('approval-status')).toHaveTextContent('Rejected');
    expect(screen.queryByTestId('approval-approve')).toBeNull();
    expect(screen.queryByTestId('approval-error')).toBeNull();
  });

  it('expired', async () => {
    await renderCard(eventApproval({ status: 'EXPIRED' }));

    expect(screen.getByTestId('approval-status')).toHaveTextContent('Expired');
    expect(screen.getByText('This waited too long, so nothing was done. Ask the assistant again if you still want it.')).toBeTruthy();
    expect(screen.queryByTestId('approval-approve')).toBeNull();
  });

  it.each([
    ['GOOGLE_REQUEST_FAILED', "Google didn't answer the way it should. Try again in a moment."],
    ['CONNECTION_NOT_CONNECTED', "Google isn't connected. Connect it first."],
  ])('failed with %s in words', async (errorKey, sentence) => {
    await renderCard(eventApproval({ status: 'FAILED', errorKey }));

    expect(screen.getByTestId('approval-status')).toHaveTextContent('Failed');
    expect(screen.getByTestId('approval-error')).toHaveTextContent(`You approved it, but it didn't go through. ${sentence}`);
    expect(screen.queryByTestId('approval-approve')).toBeNull();
    expect(screen.queryByTestId('approval-reject')).toBeNull();
  });

  it('failed with no reason given', async () => {
    await renderCard(eventApproval({ status: 'FAILED', errorKey: null }));

    expect(screen.getByTestId('approval-error')).toHaveTextContent("You approved it, but it didn't go through.");
  });
});

describe('the card a conversation points at', () => {
  it('draws the chip while the queue has not been read', async () => {
    store = makeStore();
    let land: (value: unknown) => void = () => {};
    approvals.mockReturnValue(new Promise((resolve) => (land = resolve)));

    await renderLive('event-1');

    expect(screen.getByText('the chip')).toBeTruthy();
    expect(screen.queryByTestId('approval-old')).toBeNull();

    await act(async () => {
      land({ success: queue([eventApproval()]) });
    });
    await waitFor(() => expect(screen.getByTestId('approval-card-event-1')).toBeTruthy());
    expect(screen.queryByText('the chip')).toBeNull();
  });

  it('looks once for an id the queue does not hold, and finds a card queued a second ago', async () => {
    approvals.mockResolvedValue({ success: queue([taskApproval()]) });

    await renderLive('task-1');

    await waitFor(() => expect(screen.getByTestId('approval-card-task-1')).toBeTruthy());
    expect(approvals).toHaveBeenCalledTimes(1);
  });

  it('falls back to the chip, with a line, for one settled long ago', async () => {
    await renderLive('long-gone');

    await waitFor(() => expect(screen.getByTestId('approval-old')).toHaveTextContent('This was decided a while ago.'));
    expect(screen.getByText('the chip')).toBeTruthy();
    expect(approvals).toHaveBeenCalledTimes(1);
  });
});

/**
 * A change to the beFree ledger is about money, so every value beFree will be given is on the
 * card before any tap. There is nothing to open and nothing to link to afterwards.
 */
describe('a change to the beFree ledger', () => {
  it('shows the tool beFree will run and each value it will be given, without a tap', async () => {
    await renderCard(befreeApproval());

    const card = screen.getByTestId('approval-card-befree-1');
    expect(card).toHaveTextContent(/Change in beFree/);
    expect(card).toHaveTextContent(/Record lunch: 12\.50 EUR/);
    const detail = screen.getByTestId('approval-befree');
    expect(detail).toHaveTextContent(/In beFree: Add a transaction/);
    expect(detail).toHaveTextContent(/Amount: -12\.5/);
    expect(detail).toHaveTextContent(/Description: Lunch/);
    expect(detail).toHaveTextContent(/Category: Food/);
    expect(screen.queryByTestId('approval-details-toggle')).toBeNull();
    expect(screen.getByTestId('approval-approve')).toBeTruthy();
    expect(screen.getByTestId('approval-reject')).toBeTruthy();
  });

  it('approves through the same call and says it is done, with no link', async () => {
    approve.mockResolvedValue({ success: befreeApproval({ status: 'DONE' }) });
    await renderCard(befreeApproval());

    await press('approval-approve');

    await waitFor(() => expect(notify.success).toHaveBeenCalled());
    expect(approve).toHaveBeenCalledTimes(1);
    expect(approve.mock.calls[0][0]).toBe('befree-1');
    expect(screen.queryByTestId('approval-link')).toBeNull();
  });

  /** The shared connection keys are worded for Google. On this card they are said for beFree. */
  it('says why an approved change is held in words about beFree, and keeps both buttons', async () => {
    await renderCard(befreeApproval({ errorKey: 'CONNECTION_NOT_CONNECTED' }));

    const error = screen.getByTestId('approval-error');
    expect(error).toHaveTextContent(/beFree isn't connected/);
    expect(error).not.toHaveTextContent(/Google/);
    expect(screen.getByTestId('approval-approve')).toBeTruthy();
    expect(screen.getByTestId('approval-reject')).toBeTruthy();
  });

  it('says a failed change with a line that sends the person to check beFree', async () => {
    await renderCard(befreeApproval({ status: 'FAILED', errorKey: 'BEFREE_REQUEST_FAILED' }));

    expect(screen.getByTestId('approval-error')).toHaveTextContent(/Check beFree before asking again/);
    expect(screen.queryByTestId('approval-approve')).toBeNull();
  });
});

/**
 * A change in Notion. Every value is on the card; the text of a page is cut to a few lines
 * until the card is opened, so a long page does not push the two buttons off the screen.
 */
describe('a change in Notion', () => {
  it('shows the tool Notion will run and where each value sits', async () => {
    await renderCard(notionApproval());

    const card = screen.getByTestId('approval-card-notion-1');
    expect(card).toHaveTextContent(/Change in Notion/);
    expect(card).toHaveTextContent(/Create the page Reading notes/);
    const detail = screen.getByTestId('approval-notion');
    expect(detail).toHaveTextContent(/In Notion: Create pages/);
    expect(detail).toHaveTextContent(/Parent · Page id: abc123/);
    expect(detail).toHaveTextContent(/Pages · Properties · Title: Reading notes/);
    expect(screen.getByTestId('approval-notion-text')).toHaveTextContent(/# Chapter one/);
    expect(screen.getByTestId('approval-approve')).toBeTruthy();
    expect(screen.getByTestId('approval-reject')).toBeTruthy();
  });

  it("cuts a page's text to a few lines until the card is opened", async () => {
    await renderCard(notionApproval());
    expect(screen.getByTestId('approval-notion-text').props.numberOfLines).toBe(6);

    await press('approval-details-toggle');

    expect(screen.getByTestId('approval-notion-text').props.numberOfLines).toBeUndefined();
    expect(screen.getByText('Hide details')).toBeTruthy();
  });

  it('offers nothing to open when every value is short', async () => {
    const short = notionApproval();
    (short.detail as { arguments: unknown }).arguments = { page_id: 'abc123', title: 'Reading notes' };
    await renderCard(short);

    expect(screen.queryByTestId('approval-details-toggle')).toBeNull();
    expect(screen.queryByTestId('approval-notion-text')).toBeNull();
  });

  it('opens the page in Notion once it is done', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await renderCard(notionApproval({ status: 'DONE', link: 'https://www.notion.so/Reading-notes-abc123' }));

    expect(screen.getByTestId('approval-link')).toHaveTextContent(/Open in Notion/);
    await press('approval-link');

    expect(open).toHaveBeenCalledWith('https://www.notion.so/Reading-notes-abc123');
    open.mockRestore();
  });

  /** Approved while Notion is set to Read: the shared key names Google, this card names Notion. */
  it('says why an approved change is held in words about Notion, and keeps both buttons', async () => {
    await renderCard(notionApproval({ errorKey: 'CONNECTION_CONSENT_NEEDED' }));

    const error = screen.getByTestId('approval-error');
    expect(error).toHaveTextContent(/Notion is set to Read here/);
    expect(error).not.toHaveTextContent(/Google/);
    expect(screen.getByTestId('approval-approve')).toBeTruthy();
    expect(screen.getByTestId('approval-reject')).toBeTruthy();
  });

  it('says a failed change with a line that sends the person to check Notion', async () => {
    await renderCard(notionApproval({ status: 'FAILED', errorKey: 'NOTION_REQUEST_FAILED' }));

    expect(screen.getByTestId('approval-error')).toHaveTextContent(/Check Notion before asking again/);
    expect(screen.queryByTestId('approval-approve')).toBeNull();
  });
});
