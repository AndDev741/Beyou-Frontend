/**
 * The assistant on the dashboard.
 *
 * The dashboard stays the first screen after sign-in on the phone, and the chat lives in a
 * sheet that shows nothing until it is opened. So the three things a person has to see
 * without opening anything are drawn here: the way in, a note the assistant left while they
 * were away, and what it is waiting for a yes or a no on. A quiet day is one row.
 *
 * Boundary mocked: the connections API, expo-router, notify and the assistant bus.
 */
const mockPush = jest.fn();
/** Every focus callback on screen, and what each handed back to run when the screen is left. */
const mockFocusAll = new Set<() => void | (() => void)>();
const mockBlurAll = new Map<() => void | (() => void), () => void>();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
  useFocusEffect: (callback: () => void | (() => void)) => {
    require('react').useEffect(() => {
      mockFocusAll.add(callback);
      const blur = callback();
      if (typeof blur === 'function') mockBlurAll.set(callback, blur);
      return () => {
        mockFocusAll.delete(callback);
        mockBlurAll.delete(callback);
      };
    }, [callback]);
  },
}));
jest.mock('@beyou/api/connections/connectionsApi');
jest.mock('../src/notify', () => ({
  notify: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() },
}));
jest.mock('../src/ui/agent/agentPanelBus', () => ({ openAgentPanel: jest.fn(), openAgentPanelAt: jest.fn() }));

import { Provider } from 'react-redux';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { approveApproval, getAgentHome, getApprovals } from '@beyou/api/connections/connectionsApi';
import type { AgentHome, Approvals } from '@beyou/types/connections/connections';
import { tutorialCompletedEnter } from '@beyou/state/user/perfilSlice';
import '../src/i18n';
import { makeStore } from '../src/store';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import { openAgentPanel, openAgentPanelAt } from '../src/ui/agent/agentPanelBus';
import AssistantHomeCard from '../src/connections/AssistantHomeCard';
import { eventApproval, home, mailApproval, queue, taskApproval } from './fixtures/connections';

const approvals = getApprovals as jest.Mock;
const summary = getAgentHome as jest.Mock;

let store: ReturnType<typeof makeStore>;

const serve = (lists: Approvals, proactive: Partial<AgentHome['proactive']> = {}) => {
  approvals.mockResolvedValue({ success: lists });
  summary.mockResolvedValue({ success: home(proactive, lists.pending.length) });
};

const renderCard = async () => {
  const view = await render(
    <Provider store={store}>
      <BeyouThemeProvider>
        <AssistantHomeCard />
      </BeyouThemeProvider>
    </Provider>,
  );
  if (store.getState().perfil.isTutorialCompleted) {
    await waitFor(() => expect(store.getState().connections.home).not.toBeNull());
  }
  return view;
};

/** Another screen is pushed on top, then the person comes back. */
const leaveAndComeBack = async () => {
  await act(async () => {
    for (const blur of [...mockBlurAll.values()]) blur();
  });
  await act(async () => {
    for (const focus of [...mockFocusAll]) {
      const blur = focus();
      if (typeof blur === 'function') mockBlurAll.set(focus, blur);
    }
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockFocusAll.clear();
  mockBlurAll.clear();
  store = makeStore();
  store.dispatch(tutorialCompletedEnter(true));
  serve(queue());
});

describe('on a quiet day', () => {
  it('is one row that opens the assistant', async () => {
    await renderCard();

    expect(screen.getByTestId('assistant-home')).toHaveTextContent(/Assistant/);
    expect(screen.queryByTestId('assistant-home-note')).toBeNull();
    expect(screen.queryByTestId('assistant-home-approvals')).toBeNull();

    await act(async () => {
      fireEvent.press(screen.getByTestId('assistant-home-open'));
    });

    expect(openAgentPanel).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('reads the queue and the summary once as it mounts', async () => {
    await renderCard();

    expect(approvals).toHaveBeenCalledTimes(1);
    expect(summary).toHaveBeenCalledTimes(1);
  });
});

describe('during onboarding', () => {
  it('draws nothing and asks the server for nothing', async () => {
    store.dispatch(tutorialCompletedEnter(false));
    serve(queue([eventApproval()]), { unread: true, updatesChatId: 'u1' });

    await renderCard();

    expect(screen.queryByTestId('assistant-home')).toBeNull();
    expect(approvals).not.toHaveBeenCalled();
    expect(summary).not.toHaveBeenCalled();
  });

  it('appears once onboarding is over', async () => {
    store.dispatch(tutorialCompletedEnter(false));
    await renderCard();

    await act(async () => {
      store.dispatch(tutorialCompletedEnter(true));
    });

    await waitFor(() => expect(screen.getByTestId('assistant-home')).toBeTruthy());
    expect(approvals).toHaveBeenCalledTimes(1);
  });
});

describe('a note the assistant left on its own', () => {
  it('says so, and "Read it" opens the conversation its notes are in', async () => {
    serve(queue(), { enabled: true, unread: true, updatesChatId: 'updates-1' });
    await renderCard();

    expect(screen.getByTestId('assistant-home-note')).toHaveTextContent(
      /The assistant left you a note while you were away\./,
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId('assistant-home-note-open'));
    });

    expect(openAgentPanelAt).toHaveBeenCalledWith({ chatId: 'updates-1' });
    expect(openAgentPanel).not.toHaveBeenCalled();
  });

  it('is not shown once it was read', async () => {
    serve(queue(), { enabled: true, unread: false, updatesChatId: 'updates-1' });

    await renderCard();

    expect(screen.queryByTestId('assistant-home-note')).toBeNull();
  });

  it('is not shown without a conversation to open', async () => {
    serve(queue(), { unread: true, updatesChatId: null });

    await renderCard();

    expect(screen.queryByTestId('assistant-home-note')).toBeNull();
  });
});

describe('what waits for a yes or a no', () => {
  it('draws the tray with its count and a card for each', async () => {
    serve(queue([eventApproval(), taskApproval()]));
    await renderCard();

    const tray = screen.getByTestId('assistant-home-approvals');
    expect(within(tray).getByTestId('approvals-title')).toHaveTextContent('Waiting for you (2)');
    expect(within(tray).getByTestId('approval-card-event-1')).toBeTruthy();
    expect(within(tray).getByTestId('approval-card-task-1')).toBeTruthy();
  });

  it('can be answered from the dashboard, and the card stays to say how it ended', async () => {
    serve(queue([eventApproval(), mailApproval()]));
    (approveApproval as jest.Mock).mockResolvedValue({
      success: eventApproval({ status: 'DONE', link: 'https://calendar.google.com/event?eid=1' }),
    });
    await renderCard();

    await act(async () => {
      fireEvent.press(within(screen.getByTestId('approval-card-event-1')).getByTestId('approval-approve'));
    });

    await waitFor(() => expect(screen.getByTestId('approvals-title')).toHaveTextContent('Waiting for you (1)'));
    expect(within(screen.getByTestId('approval-card-event-1')).getByTestId('approval-status')).toHaveTextContent('Done');
  });

  it('takes a link into the app to its screen', async () => {
    serve(queue([taskApproval()]));
    (approveApproval as jest.Mock).mockResolvedValue({
      success: taskApproval({ status: 'DONE', link: '/calendar?date=2026-12-12' }),
    });
    await renderCard();

    await act(async () => {
      fireEvent.press(screen.getByTestId('approval-approve'));
    });
    await waitFor(() => expect(screen.getByTestId('approval-link')).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByTestId('approval-link'));
    });

    expect(mockPush).toHaveBeenCalledWith('/calendar?date=2026-12-12');
  });

  it('starts over with what is still waiting when the person comes back to the dashboard', async () => {
    serve(queue([eventApproval(), mailApproval()]));
    (approveApproval as jest.Mock).mockResolvedValue({ success: eventApproval({ status: 'DONE' }) });
    await renderCard();
    await act(async () => {
      fireEvent.press(within(screen.getByTestId('approval-card-event-1')).getByTestId('approval-approve'));
    });
    await waitFor(() => expect(screen.getByTestId('approvals-title')).toHaveTextContent('Waiting for you (1)'));
    serve(queue([mailApproval()], [eventApproval({ status: 'DONE' })]));
    approvals.mockClear();

    await leaveAndComeBack();

    await waitFor(() => expect(screen.queryByTestId('approval-card-event-1')).toBeNull());
    expect(screen.getByTestId('approval-card-mail-1')).toBeTruthy();
    // Coming back asks again: nothing pushes a new proposal to the phone.
    expect(approvals).toHaveBeenCalledTimes(1);
  });

  it('shows a proposal that arrived while another screen was on top', async () => {
    await renderCard();
    expect(screen.queryByTestId('assistant-home-approvals')).toBeNull();
    serve(queue([mailApproval()]), { unread: true, updatesChatId: 'updates-1' });

    await leaveAndComeBack();

    await waitFor(() => expect(screen.getByTestId('approval-card-mail-1')).toBeTruthy());
    expect(screen.getByTestId('assistant-home-note')).toBeTruthy();
  });
});
