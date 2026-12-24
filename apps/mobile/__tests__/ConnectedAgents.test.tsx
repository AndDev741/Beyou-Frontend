/**
 * The outside agents on the phone: drawn only when there is one, and ended only after a yes.
 */
jest.mock('@beyou/api/connections/agentsApi');
jest.mock('../src/notify', () => ({
  notify: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() },
}));

import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { disconnectAgent, getConnectedAgents } from '@beyou/api/connections/agentsApi';
import type { ConnectedAgent } from '@beyou/types/connections/connections';
import '../src/i18n';
import ConnectedAgents from '../src/connections/ConnectedAgents';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';

const read = getConnectedAgents as jest.Mock;
const end = disconnectAgent as jest.Mock;
const claude: ConnectedAgent = {
  id: 'a1',
  app: 'Claude',
  write: true,
  outsideApps: false,
  connectedAt: '2026-12-24T10:00:00Z',
  lastUsedAt: null,
};
const listOf = (...agents: ConnectedAgent[]) => ({ success: { address: 'https://x/mcp', agents } });

const draw = () =>
  render(
    <BeyouThemeProvider>
      <ConnectedAgents />
    </BeyouThemeProvider>,
  );

beforeEach(() => jest.clearAllMocks());

it('draws nothing for an account with no agent', async () => {
  read.mockResolvedValue(listOf());
  await draw();
  await waitFor(() => expect(read).toHaveBeenCalled());
  expect(screen.queryByTestId('connected-agents')).toBeNull();
});

it('shows how far an agent was let in, and disconnects it after the confirmation', async () => {
  read.mockResolvedValue(listOf(claude));
  end.mockResolvedValue(listOf());
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await draw();

  expect(await screen.findByText('Reads and changes your Beyou')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('agent-disconnect-a1'));
  expect(end).not.toHaveBeenCalled();

  const confirm = alert.mock.calls[0][2]?.find((button) => button.style === 'destructive');
  await act(async () => confirm?.onPress?.());
  await waitFor(() => expect(screen.queryByTestId('connected-agents')).toBeNull());
  expect(end).toHaveBeenCalledWith('a1', expect.any(Function));
});
