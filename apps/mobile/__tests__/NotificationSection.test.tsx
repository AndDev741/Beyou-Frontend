/**
 * The mail switches on the phone: the engagement mail, and Second Brain's mail.
 *
 * Same rules as web's NotificationConfiguration, asserted here too rather than assumed:
 * the two screens read the same endpoint but are separate components, and the one that
 * matters most — putting the switch back when the save fails — is exactly the kind of
 * thing that gets written on one platform and forgotten on the other.
 */
// `mock`-prefixed on purpose: jest.mock factories are hoisted above these declarations,
// and jest only permits a factory to reference out-of-scope names that start with "mock".
const mockGetPreferences = jest.fn();
const mockUpdatePreferences = jest.fn();
const mockNotifyError = jest.fn();

jest.mock('@beyou/api/notification/notificationPreferences', () => ({
  getNotificationPreferences: () => mockGetPreferences(),
  updateNotificationPreferences: (patch: unknown) => mockUpdatePreferences(patch),
}));

jest.mock('@beyou/api/apiError', () => ({
  getFriendlyErrorMessage: () => 'Something went wrong',
}));

jest.mock('../src/notify', () => ({
  notify: { error: (message: string) => mockNotifyError(message), success: jest.fn() },
}));

// A marker: the switch has its own rules and its own test (AssistantPushSwitch.test.tsx).
jest.mock('../src/push/AssistantPushSwitch', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ testID, tone }: { testID?: string; tone?: string }) => <View testID={testID} accessibilityLabel={tone} />,
  };
});

import { render, screen, waitFor, act, fireEvent } from '@testing-library/react-native';
import '../src/i18n';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import NotificationSection from '../src/ui/config/NotificationSection';

const wrap = async () =>
  render(
    <BeyouThemeProvider>
      <NotificationSection />
    </BeyouThemeProvider>,
  );

const toggle = () => screen.getByTestId('engagement-email-toggle');

describe('NotificationSection', () => {
  beforeEach(() => {
    mockGetPreferences.mockReset();
    mockUpdatePreferences.mockReset();
    mockNotifyError.mockReset();
  });

  it('carries the switch for the assistant\'s notifications, in the settings tone', async () => {
    mockGetPreferences.mockResolvedValue({ data: { engagementEmail: true } });

    await wrap();

    expect(screen.getByTestId('assistant-push-settings').props.accessibilityLabel).toBe('settings');
  });

  it('shows the stored value once loaded', async () => {
    mockGetPreferences.mockResolvedValue({ data: { engagementEmail: true } });

    await wrap();

    await waitFor(() => expect(toggle().props.value).toBe(true));
  });

  it('reflects an account that has opted out', async () => {
    mockGetPreferences.mockResolvedValue({ data: { engagementEmail: false } });

    await wrap();

    await waitFor(() => expect(toggle().props.disabled).toBe(false));
    expect(toggle().props.value).toBe(false);
  });

  it('sends the new value when flipped', async () => {
    mockGetPreferences.mockResolvedValue({ data: { engagementEmail: true } });
    mockUpdatePreferences.mockResolvedValue({ data: { engagementEmail: false } });

    await wrap();
    await waitFor(() => expect(toggle().props.disabled).toBe(false));

    // fireEvent's valueChange, not props.onValueChange: getByTestId returns the host
    // Switch, which forwards the handler natively and does not expose it as a prop.
    await act(async () => {
      fireEvent(toggle(), 'valueChange', false);
    });

    expect(mockUpdatePreferences).toHaveBeenCalledWith(false);
    await waitFor(() => expect(toggle().props.value).toBe(false));
  });

  /**
   * The switch moves before the request answers, so a failure has to move it back.
   * Otherwise the screen claims an opt-out the server never recorded, and the next mail
   * makes the toggle look broken.
   */
  it('puts the switch back when the save fails', async () => {
    mockGetPreferences.mockResolvedValue({ data: { engagementEmail: true } });
    mockUpdatePreferences.mockResolvedValue({ error: { errorKey: 'UnexpectedError' } });

    await wrap();
    await waitFor(() => expect(toggle().props.disabled).toBe(false));

    // fireEvent's valueChange, not props.onValueChange: getByTestId returns the host
    // Switch, which forwards the handler natively and does not expose it as a prop.
    await act(async () => {
      fireEvent(toggle(), 'valueChange', false);
    });

    await waitFor(() => expect(toggle().props.value).toBe(true));
    expect(mockNotifyError).toHaveBeenCalled();
  });

  /**
   * A preference nobody can read is not one anybody should be able to write: a disabled
   * switch cannot send a value derived from a failed load.
   */
  it('stays unavailable when the preference cannot be loaded', async () => {
    mockGetPreferences.mockResolvedValue({ error: { errorKey: 'UnexpectedError' } });

    await wrap();

    await waitFor(() => expect(toggle().props.disabled).toBe(true));
    expect(mockUpdatePreferences).not.toHaveBeenCalled();
  });
});

/**
 * Second Brain's mail (the week's closing on Monday, a question when the person drifts). The
 * same preference the Second Brain screen shows among its sources, saved through the same
 * call, so either place turns it on or off.
 */
describe('the Second Brain switch', () => {
  const secondBrain = () => screen.getByTestId('second-brain-email-toggle');

  beforeEach(() => {
    mockGetPreferences.mockReset();
    mockUpdatePreferences.mockReset();
    mockNotifyError.mockReset();
  });

  it('shows the stored value and says what is mailed', async () => {
    mockGetPreferences.mockResolvedValue({ data: { engagementEmail: true, secondBrainEmail: true } });

    await wrap();

    await waitFor(() => expect(secondBrain().props.value).toBe(true));
    expect(secondBrain().props.accessibilityLabel).toBe('Send me Second Brain emails');
    expect(
      screen.getByText("The week's closing on Monday and a question when you drift, sent to your account's address."),
    ).toBeTruthy();
  });

  /** Opt-in, and a server from before the weekly review does not send the field at all. */
  it('is off for an account that never asked, and for a server that does not know it', async () => {
    mockGetPreferences.mockResolvedValue({ data: { engagementEmail: true } });

    await wrap();

    await waitFor(() => expect(secondBrain().props.disabled).toBe(false));
    expect(secondBrain().props.value).toBe(false);
  });

  /** The PUT is partial: sending only this field leaves the engagement switch as it is. */
  it('sends only its own field, and leaves the other switch alone', async () => {
    mockGetPreferences.mockResolvedValue({ data: { engagementEmail: true, secondBrainEmail: false } });
    mockUpdatePreferences.mockResolvedValue({ data: { engagementEmail: true, secondBrainEmail: true } });

    await wrap();
    await waitFor(() => expect(secondBrain().props.disabled).toBe(false));

    await act(async () => {
      fireEvent(secondBrain(), 'valueChange', true);
    });

    expect(mockUpdatePreferences).toHaveBeenCalledTimes(1);
    expect(mockUpdatePreferences).toHaveBeenCalledWith({ secondBrainEmail: true });
    await waitFor(() => expect(secondBrain().props.value).toBe(true));
    expect(toggle().props.value).toBe(true);
  });

  it('puts only its own switch back when the save fails', async () => {
    mockGetPreferences.mockResolvedValue({ data: { engagementEmail: true, secondBrainEmail: false } });
    mockUpdatePreferences.mockResolvedValue({ error: { errorKey: 'UnexpectedError' } });

    await wrap();
    await waitFor(() => expect(secondBrain().props.disabled).toBe(false));

    await act(async () => {
      fireEvent(secondBrain(), 'valueChange', true);
    });

    await waitFor(() => expect(secondBrain().props.value).toBe(false));
    expect(toggle().props.value).toBe(true);
    expect(mockNotifyError).toHaveBeenCalledTimes(1);
  });

  /** Two saves in flight would each repaint over the other's switch, so the second one waits. */
  it('holds both switches while one save is out', async () => {
    mockGetPreferences.mockResolvedValue({ data: { engagementEmail: true, secondBrainEmail: false } });
    let finish!: (value: unknown) => void;
    mockUpdatePreferences.mockReturnValue(new Promise((resolve) => (finish = resolve)));

    await wrap();
    await waitFor(() => expect(secondBrain().props.disabled).toBe(false));

    await act(async () => {
      fireEvent(secondBrain(), 'valueChange', true);
    });

    expect(secondBrain().props.value).toBe(true);
    expect(secondBrain().props.disabled).toBe(true);
    expect(toggle().props.disabled).toBe(true);

    await act(async () => {
      finish({ data: { engagementEmail: true, secondBrainEmail: true } });
    });

    expect(secondBrain().props.disabled).toBe(false);
    expect(toggle().props.disabled).toBe(false);
  });

  it('stays unavailable when the preferences cannot be loaded', async () => {
    mockGetPreferences.mockResolvedValue({ error: { errorKey: 'UnexpectedError' } });

    await wrap();

    await waitFor(() => expect(secondBrain().props.disabled).toBe(true));
    expect(mockUpdatePreferences).not.toHaveBeenCalled();
  });
});
