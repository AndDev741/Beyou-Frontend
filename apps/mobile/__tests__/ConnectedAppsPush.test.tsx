/**
 * Where the notification switch sits in Connected apps: under the block, and only once
 * something is connected. Before that nothing can notify, and a switch for nothing is noise.
 *
 * The switch itself is replaced by a marker: its own rules are in AssistantPushSwitch.test.tsx.
 */
jest.mock('@beyou/api/connections/connectionsApi');
jest.mock('../src/notify', () => ({
  notify: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() },
}));
jest.mock('../src/ui/agent/agentPanelBus', () => ({ openAgentPanelAt: jest.fn() }));
jest.mock('../src/push/AssistantPushSwitch', () => {
  const { View } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ testID }: { testID?: string }) => <View testID={testID} /> };
});

import { AppState } from 'react-native';
import { Provider } from 'react-redux';
import { render, screen, waitFor } from '@testing-library/react-native';
import { getAgentHome, getApprovals, getConnections } from '@beyou/api/connections/connectionsApi';
import type { Connections } from '@beyou/types/connections/connections';
import '../src/i18n';
import { makeStore } from '../src/store';
import { BeyouThemeProvider } from '../src/theme/ThemeProvider';
import ConnectedApps from '../src/connections/ConnectedApps';
import { befree, connected, home, notConnected, notion, queue } from './fixtures/connections';

const show = async (connections: Connections) => {
  (getConnections as jest.Mock).mockResolvedValue({ success: connections });
  (getAgentHome as jest.Mock).mockResolvedValue({ success: home() });
  (getApprovals as jest.Mock).mockResolvedValue({ success: queue() });
  await render(
    <Provider store={makeStore()}>
      <BeyouThemeProvider>
        <ConnectedApps />
      </BeyouThemeProvider>
    </Provider>,
  );
  await waitFor(() => expect(screen.queryByTestId('connections-loading')).toBeNull());
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((() => ({ remove: jest.fn() })) as never);
});

it('is not offered while nothing is connected', async () => {
  await show(notConnected);

  expect(screen.queryByTestId('assistant-push')).toBeNull();
});

it('is offered once Google is connected', async () => {
  await show(connected());

  expect(screen.getByTestId('assistant-push')).toBeTruthy();
});

it('is offered for beFree alone', async () => {
  await show({ ...notConnected, befree: befree('READ') });
  expect(screen.getByTestId('assistant-push')).toBeTruthy();
});

it('is offered for Notion alone', async () => {
  await show({ ...notConnected, notion: notion('READ') });
  expect(screen.getByTestId('assistant-push')).toBeTruthy();
});
