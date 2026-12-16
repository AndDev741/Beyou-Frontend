import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { Pause, Pencil, Play, Square, Timer } from "lucide-react";
import type { RootState } from "@beyou/state/rootReducer";
import {
    CYCLE_LABEL_KEY,
    DEFAULT_POMODORO_SETTINGS,
    MAX_CYCLE_MINUTES,
    cycleMinutes,
    formatRemaining,
    pomodoroAbandoned,
    pomodoroLengthChanged,
    pomodoroPaused,
    pomodoroResumed,
    remainingMs,
    timerStatus,
} from "@beyou/state";
import { useNotebookFocus } from "../useNotebookFocus";

/**
 * The focus timer in the study room's header: start it, and while it runs, pause, change its
 * length or stop it without leaving the room.
 *
 * The room covers the app shell (`fixed inset-0 z-[70]`), and with it the floating hub that shows
 * a running cycle everywhere else (`RunningTimerHub`, z-65). So once a pomodoro started from a book,
 * nothing in the room said how long was left, and pausing meant leaving the room for the focus
 * screen. This is that hub, inside the room, with the controls a study session needs.
 *
 * It drives the app's one timer, the same store the focus screen reads, so whatever runs shows here
 * even when it was started on another page or on a routine item. It only paints and takes input:
 * crossing zero is `PomodoroOwner`'s, mounted in the shell underneath, which reports the cycle and
 * beeps. Starting goes through `notebookFocusStart`, the rule every notebook start follows.
 */
export default function StudyFocusControl({ page }: { page: { id: string; title: string } }) {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const { start, timer } = useNotebookFocus();
    const settings = useSelector((state: RootState) => state.focus.settings) ?? DEFAULT_POMODORO_SETTINGS;
    // When the room was opened from the page, the page is in the store with its habit, and the
    // cycle then runs on the habit's routine item, as it does from the page.
    const habitId = useSelector((state: RootState) => state.notebook.pages[page.id]?.habit?.id ?? null);
    const [now, setNow] = useState(() => Date.now());
    const [editing, setEditing] = useState(false);

    const status = timerStatus(timer, now);
    const live = timer && (status === "running" || status === "paused");

    // One second while it runs, nothing otherwise: a paused number is frozen.
    useEffect(() => {
        if (status !== "running") return;
        const id = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(id);
    }, [status]);

    // The editor belongs to the cycle it opened on.
    useEffect(() => {
        if (!live) setEditing(false);
    }, [live]);
    const closeEditor = useCallback(() => setEditing(false), []);

    // Every action refreshes `now` with it: resume moves `endsAt` from the current clock, and a
    // stale `now` would paint the old number until the next tick.
    const act = (action: Parameters<typeof dispatch>[0]) => {
        dispatch(action);
        setNow(Date.now());
    };

    if (!live) {
        const minutes = cycleMinutes("pomodoro", settings);
        return (
            <button type="button" onClick={() => { start(page, habitId); setNow(Date.now()); }}
                data-testid="study-focus-start"
                aria-label={t("NotebookFocusMinutes", { minutes })} title={t("NotebookFocusMinutes", { minutes })}
                className="inline-flex h-9 items-center gap-1.5 rounded-control bg-accent px-3 text-[13px] font-semibold text-on-accent hover:bg-accent-strong">
                <Timer size={15} aria-hidden="true" />
                <span className="hidden md:inline">{t("NotebookFocusMinutes", { minutes })}</span>
            </button>
        );
    }

    const paused = status === "paused";
    const iconButton = "flex h-[30px] w-[30px] items-center justify-center rounded-[8px] text-text-2 hover:bg-surface hover:text-text";

    return (
        <div role="group" aria-label={t("FocusTimerInRoom")} data-testid="study-focus"
            className="relative flex items-center gap-0.5 rounded-control bg-surface-2 p-[3px]">
            <span className="flex items-center gap-2 pl-1.5 pr-2">
                <span className={`flex h-6 w-6 items-center justify-center rounded-full ${paused ? "bg-surface text-text-2" : "bg-accent text-on-accent"}`}>
                    {paused ? <Pause size={12} aria-hidden="true" /> : <Timer size={12} aria-hidden="true" />}
                </span>
                <span className={`font-mono text-[14px] font-semibold tabular-nums ${paused ? "text-text-3" : "text-text"}`}
                    data-testid="study-focus-remaining" role="timer">
                    {formatRemaining(remainingMs(timer, now))}
                </span>
                <span className="hidden text-[11px] font-medium uppercase tracking-[0.06em] text-text-3 lg:inline" data-testid="study-focus-kind">
                    {paused ? t("FocusPaused") : t(CYCLE_LABEL_KEY[timer.kind])}
                </span>
            </span>
            {paused ? (
                <button type="button" className={iconButton} onClick={() => act(pomodoroResumed({ now: Date.now() }))}
                    aria-label={t("FocusResume")} title={t("FocusResume")} data-testid="study-focus-resume">
                    <Play size={14} aria-hidden="true" />
                </button>
            ) : (
                <button type="button" className={iconButton} onClick={() => act(pomodoroPaused({ now: Date.now() }))}
                    aria-label={t("FocusPause")} title={t("FocusPause")} data-testid="study-focus-pause">
                    <Pause size={14} aria-hidden="true" />
                </button>
            )}
            <button type="button" className={iconButton} onClick={() => setEditing((open) => !open)} aria-expanded={editing}
                aria-label={t("FocusEditLength")} title={t("FocusEditLength")} data-testid="study-focus-edit">
                <Pencil size={14} aria-hidden="true" />
            </button>
            <button type="button" className={iconButton} onClick={() => act(pomodoroAbandoned())}
                aria-label={t("FocusStop")} title={t("FocusStop")} data-testid="study-focus-stop">
                <Square size={13} aria-hidden="true" />
            </button>
            {editing && (
                <LengthEditor
                    current={timer.durationMinutes}
                    ranMs={Math.max(0, timer.durationMinutes * 60_000 - remainingMs(timer, Date.now()))}
                    onSave={(minutes) => { act(pomodoroLengthChanged({ minutes, now: Date.now() })); setEditing(false); }}
                    onClose={closeEditor}
                />
            )}
        </div>
    );
}

/**
 * The length of the cycle running now, in minutes. Never below what already ran: the field's `min`
 * refuses a lower number with the browser's own message, the line under it says why, and the
 * reducer holds the same floor. Exactly what ran ends the cycle now, and it counts.
 */
function LengthEditor({ current, ranMs, onSave, onClose }: {
    current: number; ranMs: number; onSave: (minutes: number) => void; onClose: () => void;
}) {
    const { t } = useTranslation();
    const ref = useRef<HTMLFormElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const ran = Math.max(1, Math.ceil(ranMs / 60_000));
    const [value, setValue] = useState(String(current));

    useEffect(() => {
        inputRef.current?.select();
    }, []);

    // Escape and a click elsewhere close it. `data-escape-layer` keeps the room from leaving on the
    // same Escape press.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        const onDown = (event: MouseEvent) => {
            const target = event.target as Node;
            if (ref.current && !ref.current.contains(target) && !ref.current.parentElement?.contains(target)) onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        document.addEventListener("mousedown", onDown);
        return () => {
            window.removeEventListener("keydown", onKeyDown);
            document.removeEventListener("mousedown", onDown);
        };
    }, [onClose]);

    const typed = Number(value);
    const valid = value.trim() !== "" && Number.isFinite(typed);
    const tooShort = valid && typed < ran;

    return (
        <form ref={ref} data-escape-layer="" data-testid="study-focus-edit-popover"
            onSubmit={(event) => {
                event.preventDefault();
                if (valid) onSave(typed);
            }}
            className="absolute right-0 top-[calc(100%+6px)] z-30 flex w-[240px] flex-col gap-2 rounded-card border border-border bg-surface p-3 shadow-surface">
            <label htmlFor="study-focus-minutes" className="text-[12px] font-semibold text-text">
                {t("FocusEditLengthField")}
            </label>
            <div className="flex items-center gap-2">
                <input id="study-focus-minutes" ref={inputRef} type="number" inputMode="numeric"
                    min={ran} max={MAX_CYCLE_MINUTES} value={value}
                    onChange={(event) => setValue(event.target.value)}
                    data-testid="study-focus-edit-minutes"
                    className="h-9 w-20 rounded-control border border-border bg-bg px-2 text-center font-mono text-[14px] text-text outline-none focus:border-accent" />
                <span className="text-[13px] text-text-2">min</span>
                <button type="submit" disabled={!valid} data-testid="study-focus-edit-save"
                    className="ml-auto inline-flex h-9 items-center rounded-control bg-accent px-3 text-[13px] font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-50">
                    {t("Save")}
                </button>
            </div>
            <p className={`text-[12px] ${tooShort ? "text-text" : "text-text-3"}`} data-testid="study-focus-edit-ran">
                {t("FocusEditLengthRan", { elapsed: formatRemaining(ranMs), minutes: ran })}
            </p>
        </form>
    );
}
