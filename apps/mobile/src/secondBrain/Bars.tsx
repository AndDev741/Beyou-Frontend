import { Text, View } from 'react-native';

export type Bar = {
  id: string;
  /** 0 to 100, or null for a slot with nothing to measure, which draws as an empty outline. */
  percent: number | null;
  /** The small figure over the bar: "5/6", "72%". */
  value?: string;
  /** The small label under it: a weekday. Left out where a column is too narrow for one. */
  label?: string;
  /** The whole bar as a sentence. It is what a screen reader says in place of the drawing. */
  text: string;
};

type BarsProps = {
  bars: Bar[];
  /**
   * Labels for the two ends of the row, drawn under it. For the eight weeks: a date does
   * not fit under a column 31 points wide, so the first and the last carry the axis.
   */
  ends?: [string, string];
  testID?: string;
};

const clamp = (percent: number) => Math.min(100, Math.max(0, percent));

/**
 * A row of vertical bars: the seven days of a reviewed week, the eight weeks of the pattern
 * window. The phone twin of the web's `Bars`.
 *
 * Plain Views and no chart library, like `XpSparkline`: percent heights inside a fixed-height
 * column give the same drawing at any width. The colours are the theme's tokens
 * (`bg-accent`, `bg-surface-2`), so every base and accent pack applies with nothing to keep
 * in step.
 *
 * Each column is one element for a screen reader and says its numbers as a sentence
 * ("Monday: 5 of 6 done"), since a bar's height is not something TalkBack can read.
 */
export default function Bars({ bars, ends, testID }: BarsProps) {
  return (
    <View testID={testID}>
      <View className="flex-row items-end gap-1.5">
        {bars.map((bar) => (
          <View
            key={bar.id}
            accessible
            accessibilityRole="text"
            accessibilityLabel={bar.text}
            className="min-w-0 flex-1 items-center gap-1"
            testID="second-brain-bar"
          >
            <Text className="h-3.5 font-mono text-[10px] leading-[14px] text-text-2" numberOfLines={1}>
              {bar.value ?? ''}
            </Text>
            <View
              className={`h-16 w-full max-w-[34px] justify-end overflow-hidden rounded-md ${
                bar.percent == null ? 'border border-dashed border-border' : 'bg-surface-2'
              }`}
            >
              {bar.percent != null ? (
                <View
                  className="w-full rounded-md bg-accent"
                  style={{ height: `${clamp(bar.percent)}%` }}
                  testID="second-brain-bar-fill"
                />
              ) : null}
            </View>
            {bar.label !== undefined ? (
              <Text className="h-3.5 text-[10.5px] leading-[14px] text-text-3" numberOfLines={1}>
                {bar.label}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
      {ends ? (
        // Hidden from screen readers: every column already says its own week.
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="mt-1 flex-row justify-between"
        >
          <Text className="font-mono text-[10.5px] text-text-3">{ends[0]}</Text>
          <Text className="font-mono text-[10.5px] text-text-3">{ends[1]}</Text>
        </View>
      ) : null}
    </View>
  );
}
