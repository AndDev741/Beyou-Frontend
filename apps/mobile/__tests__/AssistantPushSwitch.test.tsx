/**
 * The switch for the assistant's notifications on this phone.
 *
 * It is drawn in Connected apps and in settings, and the rules are about when it may be drawn
 * at all: never on a build that cannot receive notifications, never against a server that
 * cannot send them, and always while it is on, because off must stay reachable.
 */
const mockBuilt = jest.fn(() => true);
jest.mock('../src/push/pushBuild', () => ({ isPushBuilt: () => mockBuilt() }));

const mockStatus = jest.fn();
jest.mock('@beyou/api/notification/pushApi', () => ({ getPushStatus: () => mockStatus() }));

const mockTurnOn = jest.fn();
const mockTurnOff = jest.fn();
let mockOn = false;
const mockListeners = new Set<() => void>();
const mockSetOn = (next: boolean) => {
  mockOn = next;
  [...mockListeners].forEach((listener) => listener());
};
jest.mock('../src/push/assistantPush', () => ({
  isAssistantPushOn: () => mockOn,
  subscribeAssistantPush: (listener: () => void) => {
    mockListeners.add(listener);
    return () => mockListeners.delete(listener);
  },
  turnOnAssistantPush: (name: string) => mockTurnOn(name),
  turnOffAssistantPush: () => mockTurnOff(),
}));

import { Linking } from 'react-native';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react-native';
import '../src/i18n';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import AssistantPushSwitch from '../src/push/AssistantPushSwitch';

const wrap = async (tone?: 'sheet' | 'settings') => {
  await act(async () => {
    // `render` and `fireEvent` are promises in this version of the testing library.
    await render(
      <BeyouThemeProvider>
        <AssistantPushSwitch tone={tone} />
      </BeyouThemeProvider>,
    );
  });
};

const toggle = () => screen.getByTestId('assistant-push-switch');
const flip = async (next: boolean) => {
  await act(async () => {
    await fireEvent(toggle(), 'valueChange', next);
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockOn = false;
  mockListeners.clear();
  mockBuilt.mockReturnValue(true);
  mockStatus.mockResolvedValue({ data: { available: true } });
  mockTurnOn.mockImplementation(async () => {
    mockSetOn(true);
    return { status: 'on' };
  });
  mockTurnOff.mockImplementation(async () => {
    mockSetOn(false);
  });
});

describe('whether it is drawn', () => {
  it('draws nothing, and asks nobody, on a build without notifications', async () => {
    mockBuilt.mockReturnValue(false);

    await wrap();

    expect(screen.queryByTestId('assistant-push')).toBeNull();
    expect(mockStatus).not.toHaveBeenCalled();
  });

  it('draws nothing against a server that cannot send', async () => {
    mockStatus.mockResolvedValue({ data: { available: false } });

    await wrap();

    expect(mockStatus).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('assistant-push')).toBeNull();
  });

  it('draws nothing against a server older than the feature', async () => {
    mockStatus.mockResolvedValue({ error: { errorKey: 'UnexpectedError' } });

    await wrap();

    expect(screen.queryByTestId('assistant-push')).toBeNull();
  });

  it('is drawn, off, when the build and the server both can', async () => {
    await wrap();

    await waitFor(() => expect(toggle().props.value).toBe(false));
    expect(screen.getByText('Notifications on this phone')).toBeTruthy();
    expect(screen.getByTestId('assistant-push-detail').props.children).toContain('It never shows what an email says');
  });

  it('stays drawn while on even when the server stopped sending', async () => {
    mockOn = true;
    mockStatus.mockResolvedValue({ data: { available: false } });

    await wrap();

    // Off has to stay reachable.
    expect(toggle().props.value).toBe(true);
    expect(toggle().props.disabled).toBe(false);
  });
});

describe('turning it on', () => {
  it('hands the channel its name in the language on screen and shows on', async () => {
    await wrap();
    await waitFor(() => expect(toggle()).toBeTruthy());

    await flip(true);

    expect(mockTurnOn).toHaveBeenCalledWith('Assistant');
    expect(toggle().props.value).toBe(true);
    expect(screen.queryByTestId('assistant-push-trouble')).toBeNull();
  });

  it('says why it stayed off when the person refused', async () => {
    mockTurnOn.mockResolvedValue({ status: 'denied' });
    await wrap();
    await waitFor(() => expect(toggle()).toBeTruthy());

    await flip(true);

    expect(toggle().props.value).toBe(false);
    expect(screen.getByTestId('assistant-push-trouble').props.children).toBe('Notifications stay off until you allow them.');
    expect(screen.queryByTestId('assistant-push-open-settings')).toBeNull();
  });

  it('points to the phone settings when the system will not ask again', async () => {
    mockTurnOn.mockResolvedValue({ status: 'blocked' });
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await wrap();
    await waitFor(() => expect(toggle()).toBeTruthy());

    await flip(true);
    await act(async () => {
      await fireEvent.press(screen.getByTestId('assistant-push-open-settings'));
    });

    expect(screen.getByTestId('assistant-push-trouble').props.children).toContain("in this phone's settings");
    expect(openSettings).toHaveBeenCalledTimes(1);
    openSettings.mockRestore();
  });

  it('says so when it could not be turned on', async () => {
    mockTurnOn.mockResolvedValue({ status: 'failed', error: { errorKey: 'UnexpectedError' } });
    await wrap();
    await waitFor(() => expect(toggle()).toBeTruthy());

    await flip(true);

    expect(screen.getByTestId('assistant-push-trouble').props.children).toBe(
      "Notifications couldn't be turned on. Try again in a moment.",
    );
  });

  it('clears the earlier sentence on the next try', async () => {
    mockTurnOn.mockResolvedValueOnce({ status: 'denied' });
    await wrap();
    await waitFor(() => expect(toggle()).toBeTruthy());
    await flip(true);
    expect(screen.getByTestId('assistant-push-trouble')).toBeTruthy();

    await flip(true);

    expect(screen.queryByTestId('assistant-push-trouble')).toBeNull();
    expect(toggle().props.value).toBe(true);
  });
});

describe('turning it off', () => {
  it('calls the taking back and shows off', async () => {
    mockOn = true;
    await wrap();

    await flip(false);

    expect(mockTurnOff).toHaveBeenCalledTimes(1);
    expect(mockTurnOn).not.toHaveBeenCalled();
    expect(toggle().props.value).toBe(false);
  });
});

it('follows a change made by the other copy of the switch', async () => {
  await wrap('settings');
  await waitFor(() => expect(toggle().props.value).toBe(false));

  await act(async () => {
    mockSetOn(true);
  });

  expect(toggle().props.value).toBe(true);
});
