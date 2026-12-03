import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react-native';
import {
  SECOND_BRAIN_PATTERN,
  secondBrainPatternDraft,
  secondBrainPatternKey,
  secondBrainPatternMessage,
  secondBrainWeekLabel,
  secondBrainWeekMessage,
  secondBrainWeeksHaveData,
  type SecondBrainVerdictTone,
} from '@beyou/state';
import type { SecondBrainPattern, SecondBrainWeekPoint } from '@beyou/types/secondBrain/secondBrain';
import Button from '../ui/Button';
import Chip, { type ChipVariant } from '../ui/Chip';
import { openAgentPanelWithDraft } from '../ui/agent/agentPanelBus';
import { useBeyouTheme } from '../theme/ThemeProvider';
import Bars, { type Bar } from './Bars';
import Block from './Block';

type PatternsBlockProps = {
  /** The eight closed weeks, oldest first. Empty when the routines source is off. */
  weeks: SecondBrainWeekPoint[];
  /** At most six, in the order the server ranked them. */
  patterns: SecondBrainPattern[];
  /** False when the routines source is off: every pattern is read from routine check-ins. */
  enabled: boolean;
  /** False while onboarding runs, for the reason the questions block gives. */
  canHandOver: boolean;
};

/** The shared rule names a tone; this is the phone's chip for each. */
const TONE_CHIP: Record<SecondBrainVerdictTone, ChipVariant> = {
  ok: 'ok',
  flame: 'flame',
  neutral: 'neutral',
};

/**
 * What eight weeks show that one week cannot: a habit that dies on Mondays, an item skipped
 * more often than done, a category sliding for a month. The phone twin of the web's
 * PatternsBlock.
 *
 * The eight bars come first so the sentences have something to sit under. Each pattern is one
 * sentence with a label saying which way it points, and offers the assistant with a message
 * already written, like the drift block. A steady run is offered too: "is it time to ask more
 * of it" is as fair a question as "why did it stop".
 */
export default function PatternsBlock({ weeks, patterns, enabled, canHandOver }: PatternsBlockProps) {
  const { t, i18n } = useTranslation();
  const { theme } = useBeyouTheme();
  const locale = i18n.language;

  const hasHistory = secondBrainWeeksHaveData(weeks);
  const bars: Bar[] = weeks.map((week) => {
    const sentence = secondBrainWeekMessage(week, locale);
    return {
      id: week.weekStart,
      percent: week.percent,
      value: week.percent != null ? `${week.percent}%` : undefined,
      text: t(sentence.key, sentence.params),
    };
  });
  const first = weeks[0];
  const last = weeks[weeks.length - 1];

  // A pattern this build cannot word (a kind from a newer server) is left out.
  const worded = patterns
    .map((pattern) => ({
      pattern,
      message: secondBrainPatternMessage(pattern),
      draft: secondBrainPatternDraft(pattern),
      meta: SECOND_BRAIN_PATTERN[pattern.kind],
    }))
    .filter((entry) => entry.message !== null && entry.meta);

  return (
    <Block
      title={t('SecondBrainPatternsTitle')}
      hint={enabled && hasHistory ? t('SecondBrainPatternsHint') : undefined}
      testID="second-brain-patterns"
    >
      {hasHistory ? (
        <View className="mb-5">
          <Text accessibilityRole="header" className="mb-2.5 text-[13px] font-semibold text-text-2">
            {t('SecondBrainPatternsWeeksLabel')}
          </Text>
          <Bars
            bars={bars}
            ends={
              first && last
                ? [secondBrainWeekLabel(first.weekStart, locale), secondBrainWeekLabel(last.weekStart, locale)]
                : undefined
            }
            testID="second-brain-patterns-weeks"
          />
        </View>
      ) : null}

      {worded.length === 0 ? (
        <Text className="text-sm leading-[21px] text-text-2" testID="second-brain-patterns-empty">
          {!enabled
            ? t('SecondBrainSourceOffBlock')
            : hasHistory
              ? t('SecondBrainPatternsNothing')
              : t('SecondBrainPatternsEmpty')}
        </Text>
      ) : (
        <View>
          {worded.map(({ pattern, message, draft, meta }, index) => (
            <View
              key={secondBrainPatternKey(pattern)}
              className={`gap-2.5 ${index > 0 ? 'mt-3.5 border-t border-border pt-3.5' : ''}`}
              testID="second-brain-pattern"
            >
              <Chip variant={TONE_CHIP[meta.tone]} size="sm" className="self-start">
                {t(meta.label)}
              </Chip>
              <Text className="text-sm leading-5 text-text">{message ? t(message.key, message.params) : ''}</Text>
              {canHandOver && draft ? (
                <Button
                  text={t('SecondBrainPatternTalk')}
                  mode="ghost"
                  size="block"
                  icon={<Sparkles size={15} color={theme.text2} />}
                  onPress={() => openAgentPanelWithDraft(t(draft.key, draft.params))}
                  testID="second-brain-pattern-talk"
                />
              ) : null}
            </View>
          ))}
        </View>
      )}
    </Block>
  );
}
