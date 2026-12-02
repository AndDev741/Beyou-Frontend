import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Brain } from 'lucide-react-native';
import { briefingSecondBrain, secondBrainDriftKey, secondBrainDriftMessage } from '@beyou/state';
import type { DailyBriefing } from '@beyou/types/briefing/briefing';
import { useBeyouTheme } from '../../theme/ThemeProvider';
import Button from '../Button';

type Props = {
  briefing: DailyBriefing;
  /**
   * Closes the sheet and goes to the Second Brain screen. The sheet's owner does both: the
   * close is what records that the person saw the briefing, and a sheet is a native window
   * of its own, so a screen pushed under it while it stays up would not be seen.
   */
  onOpen: () => void;
};

/**
 * What Second Brain has for the morning, the phone's copy of the web section: a week that
 * closed and has not been read, and the things the person is drifting from, each in the
 * sentence the Second Brain screen uses.
 *
 * Renders nothing for an account that does not use Second Brain, a server that predates the
 * weekly review, or a morning with neither.
 */
export default function BriefingSecondBrain({ briefing, onOpen }: Props) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  const secondBrain = briefingSecondBrain(briefing);
  if (!secondBrain) return null;

  // An item this build cannot word (a kind from a newer server) is left out.
  const drift = secondBrain.drift
    .map((item) => ({ item, message: secondBrainDriftMessage(item) }))
    .filter((entry) => entry.message !== null);
  if (!secondBrain.reviewWeekStart && drift.length === 0) return null;

  return (
    <View
      className="rounded-xl border border-border bg-surface-2 p-3.5"
      style={{ gap: 10 }}
      testID="briefing-second-brain"
    >
      <View className="flex-row items-center gap-2">
        <Brain size={14} color={theme.accent} />
        <Text accessibilityRole="header" className="flex-1 text-sm font-semibold text-text">
          {t('BriefingSecondBrainHeading')}
        </Text>
      </View>

      {secondBrain.reviewWeekStart ? (
        <Text className="text-sm leading-5 text-text" testID="briefing-second-brain-review">
          {t('BriefingSecondBrainReview')}
        </Text>
      ) : null}

      {drift.length > 0 ? (
        <View style={{ gap: 6 }} testID="briefing-second-brain-drift">
          {drift.map(({ item, message }) => (
            <Text key={secondBrainDriftKey(item)} className="text-sm leading-5 text-text-2">
              {message ? t(message.key, message.params) : ''}
            </Text>
          ))}
        </View>
      ) : null}

      {/* Under the lines and the full width of the card: beside the heading, as on the web,
          the two do not fit on one row of a phone. */}
      <Button
        text={t('BriefingSecondBrainOpen')}
        mode="tonal"
        size="block"
        icon={<ArrowRight size={15} color={theme.accent} />}
        onPress={onOpen}
        testID="briefing-second-brain-open"
      />
    </View>
  );
}
