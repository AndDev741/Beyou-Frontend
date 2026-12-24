import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Bot } from 'lucide-react-native';
import { getFriendlyErrorMessage } from '@beyou/api/apiError';
import { disconnectAgent, getConnectedAgents } from '@beyou/api/connections/agentsApi';
import { agentAccessKey } from '@beyou/state/connections/agentRules';
import type { ConnectedAgent } from '@beyou/types/connections/connections';
import { notify } from '../notify';
import { useBeyouTheme } from '../theme/ThemeProvider';
import IconTile from '../ui/IconTile';
import { formatInstant } from './formatWhen';

/**
 * The outside agents (Claude, ChatGPT and the like) this account let into its Beyou, with a way
 * to end each one's access.
 *
 * They are connected on the web, from the agent's own app, so a phone with none has nothing to
 * do here and draws nothing. The same goes for a list that did not load.
 */
export default function ConnectedAgents() {
  const { t, i18n } = useTranslation();
  const { theme } = useBeyouTheme();
  const [agents, setAgents] = useState<ConnectedAgent[]>([]);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    const response = await getConnectedAgents(t);
    if (mounted.current && response.success) setAgents(response.success.agents);
  }, [t]);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  const disconnectNow = async (agent: ConnectedAgent) => {
    setBusy(true);
    const response = await disconnectAgent(agent.id, t);
    if (mounted.current) setBusy(false);
    if (!response.success) {
      notify.error(getFriendlyErrorMessage(t, response.error));
      void load();
      return;
    }
    if (mounted.current) setAgents(response.success.agents);
    notify.success(t('AgentsDisconnected', { app: agent.app }));
  };

  const confirm = (agent: ConnectedAgent) => {
    Alert.alert(t('AgentsDisconnectConfirmTitle', { app: agent.app }), t('AgentsDisconnectConfirmBody'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('ConnectionsDisconnectConfirm'), style: 'destructive', onPress: () => void disconnectNow(agent) },
    ]);
  };

  if (agents.length === 0) return null;

  return (
    <View className="gap-3 border-t border-border pt-4" testID="connected-agents">
      <View className="flex-row items-center gap-3">
        <IconTile size={34}>
          <Bot size={17} color={theme.accent} />
        </IconTile>
        <View className="min-w-0 flex-1">
          <Text className="text-sm font-semibold text-text">{t('AgentsTitle')}</Text>
          <Text className="mt-0.5 text-[13px] leading-[18px] text-text-2">{t('AgentsOnWeb')}</Text>
        </View>
      </View>
      {agents.map((agent) => (
        <View key={agent.id} className="flex-row items-center gap-3" testID={`agent-${agent.id}`}>
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-sm font-semibold text-text">
              {agent.app}
            </Text>
            <Text className="mt-0.5 text-[13px] leading-[18px] text-text-2">{t(agentAccessKey(agent))}</Text>
            <Text className="mt-0.5 text-[12.5px] text-text-3">
              {agent.lastUsedAt
                ? t('AgentsLastUsed', { when: formatInstant(agent.lastUsedAt, i18n.language) })
                : t('AgentsNeverUsed')}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('AgentsDisconnectLabel', { app: agent.app })}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => confirm(agent)}
            className={`min-h-[44px] justify-center active:opacity-70 ${busy ? 'opacity-60' : ''}`}
            testID={`agent-disconnect-${agent.id}`}
          >
            <Text className="text-[13px] font-semibold text-danger">{t('ConnectionsDisconnect')}</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}
