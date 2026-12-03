export type Bar = {
    id: string;
    /** 0 to 100, or null for a slot with nothing to measure, which draws as an empty outline. */
    percent: number | null;
    /** The small figure over the bar: "5/6", "72%". */
    value?: string;
    /** The small label under it: a weekday, a date. Left out where there is no room for all of them. */
    label?: string;
    /**
     * For a label wider than its bar, such as a date under the first or the last of eight: which
     * edge it holds on to, so it grows over the empty space beside it and is not cut short.
     */
    labelAlign?: "start" | "end";
    /** The whole bar as a sentence. It is what a screen reader gets, and the tooltip. */
    text: string;
};

type BarsProps = {
    bars: Bar[];
    /** What the bars are, for the group's accessible name. */
    caption: string;
    testId?: string;
};

/**
 * A row of vertical bars: the seven days of a reviewed week, the eight weeks of the pattern
 * window.
 *
 * Plain elements and no chart library. Seven or eight values do not need one, and a canvas
 * cannot read the theme's CSS variables, which is how the dashboard's charts ended up with a
 * colour resolver of their own. These take their colours from the same Tailwind tokens as the
 * rest of the page, so every theme and accent pack applies with nothing to keep in step.
 *
 * The drawing is hidden from assistive technology and the same numbers follow as a list of
 * sentences, since a bar's height is not something a screen reader can say.
 */
export default function Bars({ bars, caption, testId }: BarsProps) {
    return (
        <div role="group" aria-label={caption} data-testid={testId}>
            <div className="flex items-end gap-1.5" aria-hidden="true">
                {bars.map((bar) => (
                    <div key={bar.id} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={bar.text}>
                        <span className="h-3.5 font-mono text-[10px] leading-none text-text-2">{bar.value ?? ""}</span>
                        <span
                            className={`relative block h-16 w-full max-w-[34px] overflow-hidden rounded-md ${
                                bar.percent == null ? "border border-dashed border-border" : "bg-surface-2"
                            }`}
                        >
                            {bar.percent != null && (
                                <span
                                    className="absolute inset-x-0 bottom-0 rounded-md bg-accent transition-[height] duration-500 ease-out"
                                    style={{ height: `${Math.min(100, Math.max(0, bar.percent))}%` }}
                                    data-testid="second-brain-bar-fill"
                                />
                            )}
                        </span>
                        <span
                            className={`h-3.5 whitespace-nowrap text-[10.5px] leading-none text-text-3 ${
                                bar.labelAlign === "start"
                                    ? "self-start"
                                    : bar.labelAlign === "end"
                                      ? "self-end"
                                      : "max-w-full truncate"
                            }`}
                        >
                            {bar.label ?? ""}
                        </span>
                    </div>
                ))}
            </div>
            <ul className="sr-only">
                {bars.map((bar) => (
                    <li key={bar.id}>{bar.text}</li>
                ))}
            </ul>
        </div>
    );
}
