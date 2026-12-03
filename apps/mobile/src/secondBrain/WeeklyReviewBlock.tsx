import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Minus } from 'lucide-react-native';
import {
  secondBrainDayName,
  secondBrainDayPercent,
  secondBrainIntentionIsOpen,
  secondBrainReviewDayMessage,
  secondBrainReviewDelta,
  secondBrainReviewGoalBehindMessage,
  secondBrainReviewMoodMessage,
  secondBrainReviewMovedAreas,
  secondBrainReviewOpenCount,
  secondBrainWeekRange,
} from '@beyou/state';
import {
  SECOND_BRAIN_INTENTION_MAX,
  type SecondBrainReviewGoals,
  type SecondBrainReviewRoutine,
  type SecondBrainWeeklyReview,
} from '@beyou/types/secondBrain/secondBrain';
import BeyouIcon from '../ui/BeyouIcon';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Ring from '../ui/Ring';
import { useBeyouTheme } from '../theme/ThemeProvider';
import Bars, { type Bar } from './Bars';
import Block, { Shimmer } from './Block';
import { PatternList } from './RoutineBlock';

type WeeklyReviewBlockProps = {
  /** What the block pages through, newest first. Empty until a week closed with something in it. */
  reviews: SecondBrainWeeklyReview[];
  /** The review the page read sent. Only that one can still take an intention. */
  newestId: string | null;
  /** The Monday of the last closed week, or null when the page does not know it. */
  lastClosedWeek: string | null;
  /** True while the server writes the week that just closed. */
  writing: boolean;
  /** False until the earlier weeks were fetched, which happens the first time somebody asks. */
  earlierLoaded: boolean;
  loadingEarlier: boolean;
  /** Resolves false when the fetch failed (the caller has toasted). */
  onLoadEarlier: () => Promise<boolean>;
  /** Told about every review that comes on screen. The caller reports each one once. */
  onSeen: (review: SecondBrainWeeklyReview) => void;
  /** Resolves true when the server kept the intention. On false the caller has toasted. */
  onSaveIntention: (id: string, text: string) => Promise<boolean>;
};

const HEADING = 'text-[13px] font-semibold text-text-2';

/**
 * One of the two week controls. A square of 44 points, the least a finger needs: the shared
 * IconButton is 32, which is fine beside a text field and too small alone in a header.
 */
function WeekButton({
  label,
  disabled,
  onPress,
  testID,
  children,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
  testID: string;
  children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`h-11 w-11 items-center justify-center rounded-control active:bg-surface-2 ${
        disabled ? 'opacity-40' : ''
      }`}
      testID={testID}
    >
      {children}
    </Pressable>
  );
}

/** The week's headline: the ring, the percentage in words, and the week before. */
function Headline({ routine }: { routine: SecondBrainReviewRoutine | null }) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  if (!routine) {
    return <Text className="text-sm leading-[21px] text-text-2">{t('SecondBrainReviewNoRoutine')}</Text>;
  }
  const delta = secondBrainReviewDelta(routine);
  const DeltaIcon = delta?.direction === 'up' ? ArrowUpRight : delta?.direction === 'down' ? ArrowDownRight : Minus;
  const deltaColor =
    delta?.direction === 'up' ? theme.success : delta?.direction === 'down' ? theme.flame : theme.text2;
  return (
    <View className="flex-row items-center gap-4">
      {routine.percent != null ? (
        <Ring size={68} state="progress" progress={routine.percent / 100} label={`${routine.percent}%`} />
      ) : null}
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-semibold text-text" testID="second-brain-review-percent">
          {routine.percent != null
            ? t('SecondBrainReviewPercent', { percent: routine.percent })
            : t('SecondBrainReviewAllSkipped')}
        </Text>
        {delta ? (
          <View className="mt-1 flex-row items-center gap-1" testID="second-brain-review-delta">
            <DeltaIcon size={15} color={deltaColor} />
            <Text className="min-w-0 flex-1 text-[13px] leading-[18px]" style={{ color: deltaColor }}>
              {t(delta.key, delta.params)}
            </Text>
          </View>
        ) : null}
        <Text className="mt-1 font-mono text-xs text-text-3">
          {t('SecondBrainReviewCounts', {
            checked: routine.checked,
            skipped: routine.skipped,
            open: secondBrainReviewOpenCount(routine),
          })}
        </Text>
      </View>
    </View>
  );
}

/** A heading and the names under it: what came back this week, what started to slip. */
function Names({
  title,
  tone,
  names,
  testID,
}: {
  title: string;
  tone: 'success' | 'flame';
  names: string[];
  testID: string;
}) {
  if (names.length === 0) return null;
  return (
    <View testID={testID}>
      <Text
        accessibilityRole="header"
        className={`text-[13px] font-semibold ${tone === 'success' ? 'text-success' : 'text-flame'}`}
      >
        {title}
      </Text>
      <View className="mt-1.5 gap-1">
        {names.map((name) => (
          <Text key={name} className="text-sm leading-5 text-text">
            {name}
          </Text>
        ))}
      </View>
    </View>
  );
}

function Goals({ goals, formatNumber }: { goals: SecondBrainReviewGoals; formatNumber: (value: number) => string }) {
  const { t } = useTranslation();
  if (goals.completed.length + goals.moved.length + goals.behind.length === 0) return null;
  return (
    <View testID="second-brain-review-goals">
      <Text accessibilityRole="header" className={HEADING}>
        {t('SecondBrainReviewGoalsTitle')}
      </Text>
      <View className="mt-2 gap-1.5">
        {goals.completed.map((goal) => (
          <Text key={`done:${goal.name}`} className="text-sm leading-5 text-success">
            {t('SecondBrainReviewGoalCompleted', { name: goal.name })}
          </Text>
        ))}
        {goals.moved.map((goal) => (
          <Text key={`moved:${goal.name}`} className="text-sm leading-5 text-text">
            {t('SecondBrainReviewGoalMoved', {
              name: goal.name,
              from: formatNumber(goal.from),
              to: formatNumber(goal.to),
              target: formatNumber(goal.target),
              unit: goal.unit,
            })}
          </Text>
        ))}
        {goals.behind.map((goal) => {
          const message = secondBrainReviewGoalBehindMessage(goal);
          return (
            <Text key={`behind:${goal.name}`} className="text-sm leading-5 text-flame">
              {t(message.key, message.params)}
            </Text>
          );
        })}
      </View>
    </View>
  );
}

/**
 * What the person wants from the week ahead. One short line, kept on the review, read back by
 * the next review and carried by the assistant through the week.
 */
function IntentionForm({
  review,
  onSave,
}: {
  review: SecondBrainWeeklyReview;
  onSave: (id: string, text: string) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const kept = review.intention ?? '';
  const [text, setText] = useState(kept);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // What the server holds changed under the field: a save just landed, or the page was read
  // again after the assistant touched it. Either way the field shows what is kept.
  useEffect(() => {
    setText(kept);
  }, [kept]);

  const trimmed = text.trim();
  // Blank is a real save when there was something to clear.
  const changed = trimmed !== kept;

  const submit = async () => {
    if (!changed || saving) return;
    setSaving(true);
    const ok = await onSave(review.id, trimmed);
    setSaving(false);
    setSaved(ok);
  };

  return (
    <View>
      <Input
        compact
        multiline
        label={t('SecondBrainReviewIntentionLabel')}
        value={text}
        onChangeText={(next) => {
          setText(next);
          setSaved(false);
        }}
        maxLength={SECOND_BRAIN_INTENTION_MAX}
        accessibilityLabel={t('SecondBrainReviewIntentionLabel')}
        accessibilityHint={t('SecondBrainReviewIntentionHelp')}
        testID="second-brain-review-intention-input"
      />
      <View className="mt-1.5 flex-row items-baseline justify-between gap-3">
        <Text className="min-w-0 flex-1 text-[12px] text-text-3">{t('SecondBrainReviewIntentionHelp')}</Text>
        {text.length > SECOND_BRAIN_INTENTION_MAX * 0.8 ? (
          <Text className="font-mono text-[11px] text-text-3">
            {text.length}/{SECOND_BRAIN_INTENTION_MAX}
          </Text>
        ) : null}
      </View>
      <Button
        text={t('Save')}
        mode="tonal"
        size="auto"
        disabled={!changed}
        submitting={saving}
        onPress={() => void submit()}
        // Keeps its width while the spinner stands in for the label.
        className="mt-3 min-w-[104px] self-start"
        testID="second-brain-review-intention-save"
      />
      {saved ? (
        <Text
          accessibilityLiveRegion="polite"
          className="mt-2 text-[13px] leading-[18px] text-success"
          testID="second-brain-review-intention-saved"
        >
          {t('SecondBrainReviewIntentionSaved')}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * One week, closed: what it was against the week before, day by day, what slipped and what
 * held, the goals and areas that moved, the mood, a paragraph when the AI side is in use, and
 * one line the person writes about the week ahead. The phone twin of the web's
 * WeeklyReviewBlock.
 *
 * The numbers are as the week stood when the review was written. A check made late on a past
 * day does not change a stored review, which is why the goals read in the past tense.
 *
 * Earlier weeks are one press away and fetched on that first press. Most visits read the
 * newest review and leave, and the list of twelve is not worth a request on every one of them.
 */
export default function WeeklyReviewBlock({
  reviews,
  newestId,
  lastClosedWeek,
  writing,
  earlierLoaded,
  loadingEarlier,
  onLoadEarlier,
  onSeen,
  onSaveIntention,
}: WeeklyReviewBlockProps) {
  const { t, i18n } = useTranslation();
  const { theme } = useBeyouTheme();
  const locale = i18n.language;
  // Null follows the newest review, so a review written while the block is open comes up by
  // itself. An id pins the block to the week somebody paged to.
  const [shownId, setShownId] = useState<string | null>(null);
  // "Earlier" was pressed before the earlier weeks were fetched: step once they land.
  const [stepWhenLoaded, setStepWhenLoaded] = useState(false);

  const found = shownId ? reviews.findIndex((review) => review.id === shownId) : 0;
  const position = found < 0 ? 0 : found;
  const shown: SecondBrainWeeklyReview | undefined = reviews[position];

  useEffect(() => {
    if (shown) onSeen(shown);
  }, [shown, onSeen]);

  useEffect(() => {
    if (!stepWhenLoaded || !earlierLoaded) return;
    setStepWhenLoaded(false);
    const earlier = reviews[position + 1];
    if (earlier) setShownId(earlier.id);
  }, [stepWhenLoaded, earlierLoaded, reviews, position]);

  const formatNumber = (value: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);

  if (!shown) {
    return (
      <Block title={t('SecondBrainReviewTitle')} testID="second-brain-review">
        {writing ? (
          <View testID="second-brain-review-writing">
            <Shimmer label={t('SecondBrainReviewWriting')} lines={['100%', '90%', '66%']} />
            <Text className="mt-4 text-[12.5px] text-text-3">{t('SecondBrainReviewWriting')}</Text>
          </View>
        ) : (
          <Text className="text-sm leading-[21px] text-text-2" testID="second-brain-review-empty">
            {t('SecondBrainReviewEmpty')}
          </Text>
        )}
      </Block>
    );
  }

  const goEarlier = () => {
    if (earlierLoaded) {
      const earlier = reviews[position + 1];
      if (earlier) setShownId(earlier.id);
      return;
    }
    setStepWhenLoaded(true);
    void onLoadEarlier().then((ok) => {
      if (!ok) setStepWhenLoaded(false);
    });
  };
  const goLater = () => {
    const later = reviews[position - 1];
    // Back on the newest, the block follows it again.
    if (later) setShownId(position - 1 === 0 ? null : later.id);
  };

  const range = secondBrainWeekRange(shown.weekStart, shown.weekEnd, locale);
  const routine = shown.routine;
  const days: Bar[] = (routine?.days ?? []).map((day) => {
    const due = day.asked - day.skipped;
    const sentence = secondBrainReviewDayMessage(day, secondBrainDayName(day.date, locale));
    return {
      id: day.date,
      percent: secondBrainDayPercent(day),
      value: due > 0 ? `${day.checked}/${due}` : undefined,
      label: secondBrainDayName(day.date, locale, 'short'),
      text: t(sentence.key, sentence.params),
    };
  });
  const movedAreas = secondBrainReviewMovedAreas(shown.areas ?? []);
  const mood = shown.mood ? secondBrainReviewMoodMessage(shown.mood, formatNumber) : null;
  const intentionOpen = secondBrainIntentionIsOpen(shown, newestId, lastClosedWeek);
  const noEarlier = loadingEarlier || (earlierLoaded && position >= reviews.length - 1);
  const noLater = position === 0;
  const status = writing ? t('SecondBrainReviewWriting') : loadingEarlier ? t('SecondBrainReviewLoadingEarlier') : null;

  return (
    <Block
      title={t('SecondBrainReviewTitle')}
      hint={range ? t(range.key, range.params) : undefined}
      testID="second-brain-review"
      action={
        <View className="flex-row items-center">
          <WeekButton
            label={t('SecondBrainReviewPrevious')}
            disabled={noEarlier}
            onPress={goEarlier}
            testID="second-brain-review-earlier"
          >
            <ChevronLeft size={18} color={theme.text2} />
          </WeekButton>
          <WeekButton
            label={t('SecondBrainReviewNext')}
            disabled={noLater}
            onPress={goLater}
            testID="second-brain-review-later"
          >
            <ChevronRight size={18} color={theme.text2} />
          </WeekButton>
        </View>
      }
    >
      {status ? (
        <Text
          accessibilityLiveRegion="polite"
          className="mb-4 text-[12.5px] text-text-3"
          testID="second-brain-review-status"
        >
          {status}
        </Text>
      ) : null}

      <View className="gap-6" testID="second-brain-review-week">
        <Headline routine={routine} />

        {days.length > 0 ? (
          <View>
            <Text accessibilityRole="header" className={HEADING}>
              {t('SecondBrainReviewDaysTitle')}
            </Text>
            <View className="mt-2.5">
              <Bars bars={days} testID="second-brain-review-days" />
            </View>
          </View>
        ) : null}

        {shown.previousIntention || shown.text ? (
          <View className="gap-3">
            {shown.previousIntention ? (
              // The rule down the side is on a View: a Text takes no one-sided border on iOS.
              <View className="border-l-2 border-accent/50 pl-3">
                <Text className="text-sm leading-5 text-text-2" testID="second-brain-review-previous-intention">
                  {t('SecondBrainReviewPreviousIntention', { text: shown.previousIntention })}
                </Text>
              </View>
            ) : null}
            {shown.text ? (
              <Text className="text-[15px] leading-6 text-text" testID="second-brain-review-text">
                {shown.text}
              </Text>
            ) : null}
          </View>
        ) : null}

        {routine && (routine.slipping.length > 0 || routine.steady.length > 0) ? (
          <View className="gap-5">
            <PatternList
              title={t('SecondBrainSlipping')}
              tone="flame"
              items={routine.slipping}
              empty={t('SecondBrainNothingSlipping')}
              testID="second-brain-review-slipping"
            />
            <PatternList
              title={t('SecondBrainSteady')}
              tone="success"
              items={routine.steady}
              empty={t('SecondBrainNothingSteady')}
              testID="second-brain-review-steady"
            />
          </View>
        ) : null}

        {routine && (routine.recovered.length > 0 || routine.newlySlipping.length > 0) ? (
          <View className="gap-4">
            <Names
              title={t('SecondBrainReviewRecovered')}
              tone="success"
              names={routine.recovered}
              testID="second-brain-review-recovered"
            />
            <Names
              title={t('SecondBrainReviewNewlySlipping')}
              tone="flame"
              names={routine.newlySlipping}
              testID="second-brain-review-newly-slipping"
            />
          </View>
        ) : null}

        {shown.goals ? <Goals goals={shown.goals} formatNumber={formatNumber} /> : null}

        {movedAreas.length > 0 ? (
          <View testID="second-brain-review-areas">
            <Text accessibilityRole="header" className={HEADING}>
              {t('SecondBrainReviewAreasTitle')}
            </Text>
            <View className="mt-2 gap-3">
              {movedAreas.map((area) => {
                const up = area.percent > (area.previousPercent ?? area.percent);
                const AreaIcon = up ? ArrowUpRight : ArrowDownRight;
                const color = up ? theme.success : theme.flame;
                // The name over the numbers. Side by side, as on the web, the sentence
                // leaves a category about ten characters on a phone.
                return (
                  <View key={area.categoryId} testID="second-brain-review-area">
                    <View className="flex-row items-center gap-2">
                      <BeyouIcon id={area.iconId} size={16} color={theme.text2} showFallback />
                      <Text className="min-w-0 flex-1 text-sm text-text" numberOfLines={1}>
                        {area.name}
                      </Text>
                    </View>
                    <View className="mt-1 flex-row items-center gap-1">
                      <AreaIcon size={14} color={color} />
                      <Text className="min-w-0 flex-1 text-xs leading-4" style={{ color }}>
                        {t('SecondBrainReviewAreaChange', {
                          percent: area.percent,
                          previous: area.previousPercent,
                        })}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {mood ? (
          <Text className="text-sm leading-5 text-text-2" testID="second-brain-review-mood">
            {t(mood.key, mood.params)}
          </Text>
        ) : null}

        {intentionOpen ? (
          <View className="border-t border-border pt-5">
            {/* Keyed by the review, so a week paged to starts the field from its own text. */}
            <IntentionForm key={shown.id} review={shown} onSave={onSaveIntention} />
          </View>
        ) : shown.intention ? (
          // An older review's week ahead is over. What was wanted from it is read, not edited.
          <View className="border-t border-border pt-5">
            <Text className="text-sm leading-5 text-text-2" testID="second-brain-review-intention-kept">
              {t('SecondBrainReviewIntentionKept', { text: shown.intention })}
            </Text>
          </View>
        ) : null}
      </View>
    </Block>
  );
}
