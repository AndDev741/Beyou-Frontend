import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CloudOff, Sparkles, Target, TrendingDown } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { secondBrainDriftDraft, secondBrainDriftKey, secondBrainDriftMessage } from '@beyou/state';
import type { SecondBrainDriftItem, SecondBrainDriftKind } from '@beyou/types/secondBrain/secondBrain';
import Button from '../ui/Button';
import { openAgentPanelWithDraft } from '../ui/agent/agentPanelBus';
import { useBeyouTheme } from '../theme/ThemeProvider';
import Block from './Block';

type DriftBlockProps = {
  /** At most three, in the order the server ranked them. */
  drift: SecondBrainDriftItem[];
  /**
   * False while onboarding runs: the assistant does not open then (see AgentWidget), and a
   * draft handed to a hidden assistant would sit parked and turn up in its input days later.
   */
  canHandOver: boolean;
};

/** The icon per kind. The sentences are shared with the web app. */
const DRIFT_ICON: Record<SecondBrainDriftKind, LucideIcon> = {
  GONE_QUIET: CloudOff,
  HABIT_SLIPPING: TrendingDown,
  GOAL_BEHIND: Target,
};

/**
 * What the person is moving away from right now: a habit they were keeping that slipped this
 * week, a goal behind with its date close, days in a row with nothing checked. The phone twin
 * of the web's DriftBlock.
 *
 * It sits right under the overview because it is the overview's verdict made specific. Each
 * item offers the assistant, with a message already written in the person's own voice. The
 * hand-off only fills the assistant's input, so nothing changes until they send it.
 *
 * The block is not drawn at all with nothing drifting. An empty card saying so would be a
 * daily non-event taking the second place on the screen.
 */
export default function DriftBlock({ drift, canHandOver }: DriftBlockProps) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();

  // An item this build cannot word (a kind from a newer server) is left out.
  const items = drift
    .map((item) => ({ item, message: secondBrainDriftMessage(item), draft: secondBrainDriftDraft(item) }))
    .filter((entry) => entry.message !== null);
  if (items.length === 0) return null;

  return (
    <Block title={t('SecondBrainDriftTitle')} hint={t('SecondBrainDriftHint')} testID="second-brain-drift">
      <View>
        {items.map(({ item, message, draft }, index) => {
          const Icon = DRIFT_ICON[item.kind];
          return (
            <View
              key={secondBrainDriftKey(item)}
              className={`gap-3 ${index > 0 ? 'mt-3.5 border-t border-border pt-3.5' : ''}`}
              testID="second-brain-drift-item"
            >
              <View className="flex-row items-start gap-2.5">
                <View className="pt-0.5">
                  <Icon size={16} color={theme.flame} />
                </View>
                <Text className="min-w-0 flex-1 text-sm leading-5 text-text">
                  {message ? t(message.key, message.params) : ''}
                </Text>
              </View>
              {canHandOver && draft ? (
                <Button
                  text={t('SecondBrainDriftTalk')}
                  mode="tonal"
                  size="block"
                  icon={<Sparkles size={15} color={theme.accent} />}
                  onPress={() => openAgentPanelWithDraft(t(draft.key, draft.params))}
                  testID="second-brain-drift-talk"
                />
              ) : null}
            </View>
          );
        })}
      </View>
    </Block>
  );
}
