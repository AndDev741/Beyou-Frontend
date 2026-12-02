import { useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CalendarClock, CalendarDays, Lock, Mail, NotebookPen, Smile, StickyNote, Trophy } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { SECOND_BRAIN_SOURCE_TEXT } from '@beyou/state';
import type { SecondBrainSource, SecondBrainSourceState } from '@beyou/types/secondBrain/secondBrain';
import { useBeyouTheme } from '../theme/ThemeProvider';
import AiOffDialog from './AiOffDialog';
import Block from './Block';

type SourcesBlockProps = {
  sources: SecondBrainSourceState[];
  /** The source whose switch is waiting on the server. */
  pending: SecondBrainSource | null;
  onToggle: (source: SecondBrainSource, enabled: boolean) => void;
  /** Whether the week's closing and the drift question are also mailed. Off until asked for. */
  emailAlerts: boolean;
  /** The value the email switch is being saved to, or null when no save is out. */
  pendingEmailAlerts: boolean | null;
  onToggleEmailAlerts: (enabled: boolean) => void;
  /** True while an overview exists, which is when there is an AI side to turn off. */
  aiInUse: boolean;
  /** Resolves true when the AI side is off. On false the caller has toasted. */
  onTurnAiOff: () => Promise<boolean>;
};

/** The icon per source. The names and descriptions are shared with the web app. */
const SOURCE_ICON: Record<SecondBrainSource, LucideIcon> = {
  ROUTINES: CalendarDays,
  GOALS: Trophy,
  MOOD: Smile,
  CALENDAR: CalendarClock,
  NOTEBOOK: NotebookPen,
  IDEAS: StickyNote,
};

type SwitchRowProps = {
  icon: LucideIcon;
  name: string;
  detail: string;
  value: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
  testID: string;
};

/** One labelled switch: an icon, a name, a line saying exactly what it does, and the switch. */
function SwitchRow({ icon: Icon, name, detail, value, disabled, onChange, testID }: SwitchRowProps) {
  const { theme } = useBeyouTheme();
  return (
    <View className="flex-row items-start gap-3">
      <View className="pt-0.5">
        <Icon size={18} color={value ? theme.accent : theme.text3} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-semibold text-text">{name}</Text>
        <Text className="mt-0.5 text-[13px] leading-[18px] text-text-2">{detail}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={name}
        accessibilityHint={detail}
        // The system switch is 31 points tall on iOS. The slop brings what a finger can
        // hit to 47, and stays inside the 16 points between two rows.
        hitSlop={{ top: 8, bottom: 8 }}
        trackColor={{ true: theme.accent, false: theme.border }}
        testID={testID}
      />
    </View>
  );
}

/**
 * What Second Brain may read, where else it may reach the person, and the way out of its AI
 * side. The phone twin of the web's SourcesBlock.
 *
 * The six source switches come first. Off means off everywhere on this screen. Under them,
 * apart because it is about sending and not reading, sits the email switch, with one line
 * saying what is mailed. Last, and only while an overview exists, is the control that turns
 * the AI side off. It asks first, because it deletes the overview.
 */
export default function SourcesBlock({
  sources,
  pending,
  onToggle,
  emailAlerts,
  pendingEmailAlerts,
  onToggleEmailAlerts,
  aiInUse,
  onTurnAiOff,
}: SourcesBlockProps) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  const [confirming, setConfirming] = useState(false);
  const [turningOff, setTurningOff] = useState(false);

  const turnOff = async () => {
    if (turningOff) return;
    setTurningOff(true);
    const ok = await onTurnAiOff();
    setTurningOff(false);
    if (ok) setConfirming(false);
  };

  return (
    <Block title={t('SecondBrainSourcesTitle')} testID="second-brain-sources">
      <View className="gap-4">
        {sources.map(({ source, enabled }) => {
          const meta = SECOND_BRAIN_SOURCE_TEXT[source];
          const Icon = SOURCE_ICON[source];
          // A source this build does not know yet is skipped instead of drawn blank.
          if (!meta || !Icon) return null;
          return (
            <SwitchRow
              key={source}
              icon={Icon}
              name={t(meta.name)}
              detail={t(meta.detail)}
              // A native switch moves under the finger, so the one being saved shows where
              // it is going. If the save fails it comes back with the server's value.
              value={pending === source ? !enabled : enabled}
              // All six wait while one saves: the answer carries the whole list, and two
              // saves in flight would each paint over the other's switch.
              disabled={pending !== null}
              onChange={(next) => onToggle(source, next)}
              testID={`second-brain-source-${source}`}
            />
          );
        })}
      </View>
      <View className="mt-5 flex-row items-start gap-2 border-t border-border pt-4">
        <View className="pt-0.5">
          <Lock size={14} color={theme.text3} />
        </View>
        <Text className="min-w-0 flex-1 text-[13px] leading-[18px] text-text-2">{t('SecondBrainSourcesJournal')}</Text>
      </View>

      <View className="mt-4 border-t border-border pt-4">
        <SwitchRow
          icon={Mail}
          name={t('SecondBrainAlertsTitle')}
          detail={t('SecondBrainAlertsDetail')}
          // Shows where it is going while it saves, like the six above.
          value={pendingEmailAlerts ?? emailAlerts}
          disabled={pendingEmailAlerts !== null}
          onChange={onToggleEmailAlerts}
          testID="second-brain-email-alerts"
        />
      </View>

      {aiInUse ? (
        <View className="mt-4 items-start border-t border-border pt-4">
          <Text className="text-[13px] leading-[18px] text-text-2">{t('SecondBrainAiOffDetail')}</Text>
          <Pressable
            onPress={() => setConfirming(true)}
            accessibilityRole="button"
            // A line of text 44 points tall, so it reads as a quiet control and still takes a finger.
            className="mt-1 min-h-[44px] justify-center active:opacity-70"
            testID="second-brain-ai-off"
          >
            <Text className="text-[13px] font-semibold text-text-2 underline">{t('SecondBrainAiOffButton')}</Text>
          </Pressable>
        </View>
      ) : null}

      <AiOffDialog
        visible={confirming}
        pending={turningOff}
        onCancel={() => {
          if (!turningOff) setConfirming(false);
        }}
        onConfirm={() => void turnOff()}
      />
    </Block>
  );
}
