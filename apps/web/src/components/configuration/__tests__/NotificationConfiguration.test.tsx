import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../../test/test-utils';
import NotificationConfiguration from '../NotificationConfiguration';

const getPreferences = vi.fn();
const updatePreferences = vi.fn();

vi.mock('@beyou/api/notification/notificationPreferences', () => ({
    getNotificationPreferences: () => getPreferences(),
    updateNotificationPreferences: (patch: boolean | Record<string, unknown>) => updatePreferences(patch),
}));

vi.mock('react-toastify', () => ({
    toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('@beyou/api/apiError', () => ({
    getFriendlyErrorMessage: () => 'Something went wrong',
}));

const toggle = () => screen.getByTestId('engagement-email-toggle');
const secondBrainToggle = () => screen.getByTestId('second-brain-email-toggle');

describe('NotificationConfiguration', () => {
    beforeEach(() => {
        getPreferences.mockReset();
        updatePreferences.mockReset();
    });

    it('shows the stored value once loaded', async () => {
        getPreferences.mockResolvedValue({ data: { engagementEmail: true } });

        renderWithProviders(<NotificationConfiguration />);

        await waitFor(() => expect(toggle()).toHaveAttribute('aria-checked', 'true'));
        expect(toggle()).toBeEnabled();
    });

    it('reflects an account that has opted out', async () => {
        getPreferences.mockResolvedValue({ data: { engagementEmail: false } });

        renderWithProviders(<NotificationConfiguration />);

        await waitFor(() => expect(toggle()).toHaveAttribute('aria-checked', 'false'));
    });

    it('sends the new value when flipped', async () => {
        getPreferences.mockResolvedValue({ data: { engagementEmail: true } });
        updatePreferences.mockResolvedValue({ data: { engagementEmail: false } });

        renderWithProviders(<NotificationConfiguration />);
        await waitFor(() => expect(toggle()).toBeEnabled());

        await userEvent.click(toggle());

        expect(updatePreferences).toHaveBeenCalledWith(false);
        await waitFor(() => expect(toggle()).toHaveAttribute('aria-checked', 'false'));
    });

    /**
     * The switch moves before the request answers, so a failure has to move it back.
     * Without this a failed save leaves the UI claiming an opt-out that the server never
     * recorded — and the next mail would then look like the switch is broken.
     */
    it('puts the switch back when the save fails', async () => {
        getPreferences.mockResolvedValue({ data: { engagementEmail: true } });
        updatePreferences.mockResolvedValue({ error: { errorKey: 'UnexpectedError' } });

        renderWithProviders(<NotificationConfiguration />);
        await waitFor(() => expect(toggle()).toBeEnabled());

        await userEvent.click(toggle());

        await waitFor(() => expect(toggle()).toHaveAttribute('aria-checked', 'true'));
    });

    /**
     * A preference nobody can read is not a preference anybody should be able to write:
     * a disabled switch cannot send a value derived from a failed load.
     */
    it('stays unavailable when the preference cannot be loaded', async () => {
        getPreferences.mockResolvedValue({ error: { errorKey: 'UnexpectedError' } });

        renderWithProviders(<NotificationConfiguration />);

        await waitFor(() => expect(toggle()).toBeDisabled());
        await userEvent.click(toggle());
        expect(updatePreferences).not.toHaveBeenCalled();
    });

    /**
     * Second Brain's mail is the opposite default: off until asked for. It is its own decision,
     * so it has its own switch and saves alone.
     */
    describe('the Second Brain email switch', () => {
        it('shows what is stored, beside the engagement switch', async () => {
            getPreferences.mockResolvedValue({ data: { engagementEmail: true, secondBrainEmail: true } });

            renderWithProviders(<NotificationConfiguration />);

            await waitFor(() => expect(secondBrainToggle()).toHaveAttribute('aria-checked', 'true'));
            expect(secondBrainToggle()).toHaveAccessibleName('SecondBrainAlertsToggle');
            expect(screen.getByText('SecondBrainAlertsDetail')).toBeInTheDocument();
            expect(toggle()).toHaveAttribute('aria-checked', 'true');
        });

        /** A server from before the mail sends no such field, and nothing is mailed there. */
        it('reads a missing value as off', async () => {
            getPreferences.mockResolvedValue({ data: { engagementEmail: true } });

            renderWithProviders(<NotificationConfiguration />);

            await waitFor(() => expect(secondBrainToggle()).toBeEnabled());
            expect(secondBrainToggle()).toHaveAttribute('aria-checked', 'false');
        });

        it('saves its own field alone, leaving the engagement switch where it was', async () => {
            getPreferences.mockResolvedValue({ data: { engagementEmail: true, secondBrainEmail: false } });
            updatePreferences.mockResolvedValue({ data: { engagementEmail: true, secondBrainEmail: true } });

            renderWithProviders(<NotificationConfiguration />);
            await waitFor(() => expect(secondBrainToggle()).toBeEnabled());

            await userEvent.click(secondBrainToggle());

            expect(updatePreferences).toHaveBeenCalledWith({ secondBrainEmail: true });
            await waitFor(() => expect(secondBrainToggle()).toHaveAttribute('aria-checked', 'true'));
            expect(toggle()).toHaveAttribute('aria-checked', 'true');
        });

        it('puts the switch back when the save fails', async () => {
            getPreferences.mockResolvedValue({ data: { engagementEmail: true, secondBrainEmail: false } });
            updatePreferences.mockResolvedValue({ error: { errorKey: 'UnexpectedError' } });

            renderWithProviders(<NotificationConfiguration />);
            await waitFor(() => expect(secondBrainToggle()).toBeEnabled());

            await userEvent.click(secondBrainToggle());

            await waitFor(() => expect(secondBrainToggle()).toHaveAttribute('aria-checked', 'false'));
        });

        it('stays unavailable when the preferences cannot be loaded', async () => {
            getPreferences.mockResolvedValue({ error: { errorKey: 'UnexpectedError' } });

            renderWithProviders(<NotificationConfiguration />);

            await waitFor(() => expect(secondBrainToggle()).toBeDisabled());
            await userEvent.click(secondBrainToggle());
            expect(updatePreferences).not.toHaveBeenCalled();
        });
    });
});
