import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Linking, Pressable, Switch, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BellRing } from 'lucide-react-native';
import { getPushStatus } from '@beyou/api/notification/pushApi';
import { useBeyouTheme } from '../theme/ThemeProvider';
import {
  isAssistantPushOn,
  subscribeAssistantPush,
  turnOffAssistantPush,
  turnOnAssistantPush,
  type TurnOnOutcome,
} from './assistantPush';
import { isPushBuilt } from './pushBuild';

type AssistantPushSwitchProps = {
  /**
   * `sheet` matches the rows of Connected apps (an icon, the larger detail line); `settings`
   * matches the mail switches on the configuration screen.
   */
  tone?: 'sheet' | 'settings';
  className?: string;
  testID?: string;
};

type Trouble = Exclude<TurnOnOutcome['status'], 'on'>;

/**
 * The switch for the assistant's notifications on THIS phone.
 *
 * Drawn in two places, Connected apps and the settings screen, and both read the same answer
 * (`assistantPush`), so flipping one moves the other. It draws nothing on a build that cannot
 * receive notifications or against a server that cannot send them. A switch that is already on
 * stays drawn even then, because off must always be reachable.
 *
 * The permission sheet appears only from the person's tap here, never at start.
 */
export default function AssistantPushSwitch({ tone = 'sheet', className, testID = 'assistant-push' }: AssistantPushSwitchProps) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  const built = isPushBuilt();
  const on = useSyncExternalStore(subscribeAssistantPush, isAssistantPushOn, isAssistantPushOn);
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  // State is too late to stop a second tap; the ref is what the handler checks.
  const inFlight = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    if (!built) return undefined;
    void (async () => {
      const res = await getPushStatus();
      // Silent on failure: an older server has no such route, and then there is nothing to offer.
      if (mounted.current) setAvailable(Boolean(res.data?.available));
    })();
    return () => {
      mounted.current = false;
    };
  }, [built]);

  if (!built || (!available && !on)) return null;

  const toggle = async (next: boolean) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setTrouble(null);
    try {
      if (next) {
        const outcome = await turnOnAssistantPush(t('PushChannelName'));
        if (outcome.status !== 'on' && mounted.current) setTrouble(outcome.status);
      } else {
        await turnOffAssistantPush();
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const sheet = tone === 'sheet';
  const titleClass = sheet ? 'text-sm font-semibold text-text' : 'text-text-2 text-sm font-semibold';
  const detailClass = sheet ? 'mt-0.5 text-[13px] leading-[18px] text-text-2' : 'mt-0.5 text-text-3 text-xs';
  const noteClass = sheet ? 'text-[13px] leading-[18px] text-text-2' : 'text-text-3 text-xs';

  return (
    <View className={`gap-2 ${className ?? ''}`} testID={testID}>
      <View className="flex-row items-start gap-3">
        {sheet ? (
          <View className="pt-0.5">
            <BellRing size={18} color={on ? theme.accent : theme.text3} />
          </View>
        ) : null}
        <View className="min-w-0 flex-1">
          <Text className={titleClass}>{t('AssistantPushTitle')}</Text>
          <Text className={detailClass} testID={`${testID}-detail`}>
            {t('AssistantPushDetail')}
          </Text>
        </View>
        <Switch
          value={on}
          onValueChange={(next) => void toggle(next)}
          // Off is always allowed, even against a server that stopped sending.
          disabled={busy || (!available && !on)}
          accessibilityLabel={t('AssistantPushTitle')}
          accessibilityHint={t('AssistantPushDetail')}
          hitSlop={{ top: 8, bottom: 8 }}
          trackColor={{ true: theme.accent, false: theme.border }}
          testID={`${testID}-switch`}
        />
      </View>

      {trouble ? (
        <Text accessibilityLiveRegion="polite" className={noteClass} testID={`${testID}-trouble`}>
          {t(`AssistantPushTrouble_${trouble}`)}
        </Text>
      ) : null}

      {trouble === 'blocked' ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void Linking.openSettings().catch(() => {
              /* a phone with no settings screen to open: the sentence above still says where */
            });
          }}
          className="min-h-[44px] justify-center self-start active:opacity-70"
          testID={`${testID}-open-settings`}
        >
          <Text className="text-[13px] font-semibold text-accent">{t('AssistantPushOpenSettings')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
