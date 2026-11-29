import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";
import { FileText, HelpCircle, Layers, MessageSquareText, StickyNote, Trash2 } from "lucide-react";
import type { BookHighlight, BookQuickAction, HighlightColor } from "@beyou/types/notebook/book";
import { BOOK_QUICK_ACTIONS, HIGHLIGHT_COLORS, MAX_HIGHLIGHT_NOTE_LENGTH } from "@beyou/types/notebook/book";
import { QUICK_ACTION_LABEL_KEY } from "@beyou/state/notebook/bookReader";
import type { ViewportRect } from "@beyou/book-reader";

const GAP = 8;

/**
 * Where a floating panel goes next to a box on screen: under it, or over it when there is no room
 * below, kept inside the window. Hidden until measured so it never flashes in the corner.
 */
function useFloating(anchor: ViewportRect, ref: RefObject<HTMLElement | null>): CSSProperties {
    const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden", left: 0, top: 0 });
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const { width, height } = el.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        let top = anchor.y + anchor.height + GAP;
        if (top + height > vh - GAP) top = anchor.y - height - GAP;
        top = Math.max(GAP, Math.min(top, vh - height - GAP));
        const left = Math.max(GAP, Math.min(anchor.x + anchor.width / 2 - width / 2, vw - width - GAP));
        setStyle({ left, top });
    }, [anchor.x, anchor.y, anchor.width, anchor.height, ref]);
    return style;
}

/** Escape closes the innermost layer; `data-escape-layer` keeps the room from leaving on the same press. */
function useEscape(onClose: () => void) {
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [onClose]);
}

function ToolButton({ onClick, children, testId, label, disabled }: {
    onClick: () => void; children: ReactNode; testId: string; label?: string; disabled?: boolean;
}) {
    return (
        <button type="button" onClick={onClick} data-testid={testId} aria-label={label} title={label} disabled={disabled}
            className="inline-flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 text-[13px] font-semibold text-text hover:bg-surface-2 disabled:opacity-50">
            {children}
        </button>
    );
}

function Swatches({ current, onPick }: { current?: HighlightColor; onPick: (color: HighlightColor) => void }) {
    const { t } = useTranslation();
    return (
        <div className="flex items-center gap-1 pr-1">
            {HIGHLIGHT_COLORS.map((color) => (
                <button key={color} type="button" onClick={() => onPick(color)} data-testid={`book-color-${color}`}
                    aria-label={t("NotebookBookHighlightIn", { color: t(`NotebookBookColor${color}`) })}
                    title={t("NotebookBookHighlightIn", { color: t(`NotebookBookColor${color}`) })}
                    aria-pressed={current ? current === color : undefined}
                    className={`flex h-8 w-8 items-center justify-center rounded-full hover:bg-surface-2 ${current === color ? "ring-2 ring-accent" : ""}`}>
                    <span className="book-swatch h-4 w-4 rounded-full" data-color={color} />
                </button>
            ))}
        </div>
    );
}

export type SelectionActions = {
    onColor: (color: HighlightColor) => void;
    onNote: () => void;
    onAsk: () => void;
    onQuickAction: (action: BookQuickAction) => void;
    onToNotes: () => void;
    onCards: () => void;
    onClose: () => void;
};

/**
 * The bar over a selection in the book: highlight in one of four colours, add a note, ask the
 * tutor (or one of the quick questions, sent at once), copy into the notes, or make cards.
 *
 * Pressing it must not drop the selection it acts on, so the mouse-down is swallowed.
 */
export function SelectionToolbar({ anchor, cardsBusy, actions }: { anchor: ViewportRect; cardsBusy: boolean; actions: SelectionActions }) {
    const { t } = useTranslation();
    const ref = useRef<HTMLDivElement>(null);
    const style = useFloating(anchor, ref);
    useEscape(actions.onClose);
    return (
        <div ref={ref} role="toolbar" aria-label={t("NotebookBookSelection")} data-escape-layer="" data-testid="book-selection-toolbar"
            onMouseDown={(event) => event.preventDefault()}
            style={style}
            className="fixed z-[80] flex w-max max-w-[min(440px,calc(100vw-16px))] flex-col gap-1 rounded-card border border-border bg-surface p-1.5 shadow-surface">
            <div className="flex flex-wrap items-center gap-0.5">
                <Swatches onPick={actions.onColor} />
                <span className="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />
                <ToolButton onClick={actions.onNote} testId="book-action-note"><StickyNote size={14} aria-hidden="true" />{t("NotebookBookNote")}</ToolButton>
                <ToolButton onClick={actions.onAsk} testId="book-action-ask"><MessageSquareText size={14} aria-hidden="true" />{t("NotebookBookAsk")}</ToolButton>
                <ToolButton onClick={actions.onToNotes} testId="book-action-to-notes"><FileText size={14} aria-hidden="true" />{t("NotebookBookToNotes")}</ToolButton>
                <ToolButton onClick={actions.onCards} testId="book-action-cards" disabled={cardsBusy}>
                    <Layers size={14} aria-hidden="true" />{cardsBusy ? t("NotebookStudyWorking") : t("NotebookBookCards")}
                </ToolButton>
            </div>
            <div className="flex flex-wrap items-center gap-0.5 border-t border-border pt-1">
                <HelpCircle size={14} aria-hidden="true" className="mx-1.5 text-accent" />
                {BOOK_QUICK_ACTIONS.map((action) => (
                    <ToolButton key={action} onClick={() => actions.onQuickAction(action)} testId={`book-action-${action.toLowerCase()}`}>
                        {t(QUICK_ACTION_LABEL_KEY[action])}
                    </ToolButton>
                ))}
            </div>
        </div>
    );
}

export type HighlightActions = {
    onColor: (color: HighlightColor) => void;
    onSaveNote: (note: string) => Promise<boolean>;
    onAsk: () => void;
    onToNotes: () => void;
    onDelete: () => void;
    onClose: () => void;
};

/** What a pressed highlight offers: its colour, its note, asking about it, quoting it, removing it. */
export function HighlightPopover({ highlight, anchor, focusNote, actions }: {
    highlight: BookHighlight; anchor: ViewportRect; focusNote: boolean; actions: HighlightActions;
}) {
    const { t } = useTranslation();
    const ref = useRef<HTMLDivElement>(null);
    const noteRef = useRef<HTMLTextAreaElement>(null);
    const style = useFloating(anchor, ref);
    const [note, setNote] = useState(highlight.note ?? "");
    const [saving, setSaving] = useState(false);
    useEscape(actions.onClose);

    useEffect(() => setNote(highlight.note ?? ""), [highlight.id, highlight.note]);
    useEffect(() => {
        if (focusNote) noteRef.current?.focus();
    }, [focusNote, highlight.id]);

    // A press anywhere else closes it, the way a menu closes.
    useEffect(() => {
        const onDown = (event: MouseEvent) => {
            if (ref.current && !ref.current.contains(event.target as Node)) actions.onClose();
        };
        document.addEventListener("mousedown", onDown);
        return () => document.removeEventListener("mousedown", onDown);
    }, [actions]);

    const dirty = note.trim() !== (highlight.note ?? "").trim();
    const save = async () => {
        setSaving(true);
        await actions.onSaveNote(note.trim());
        setSaving(false);
    };

    return (
        <div ref={ref} role="dialog" aria-label={t("NotebookBookHighlightMenu")} data-escape-layer="" data-testid="book-highlight-popover"
            style={style}
            className="fixed z-[80] flex w-[min(340px,calc(100vw-16px))] flex-col gap-2 rounded-card border border-border bg-surface p-2.5 shadow-surface">
            <Swatches current={highlight.color} onPick={actions.onColor} />
            <label className="flex flex-col gap-1">
                <span className="sr-only">{t("NotebookBookNotePlaceholder")}</span>
                <textarea ref={noteRef} value={note} rows={3} maxLength={MAX_HIGHLIGHT_NOTE_LENGTH}
                    onChange={(event) => setNote(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && dirty) void save();
                    }}
                    placeholder={t("NotebookBookNotePlaceholder")}
                    data-testid="book-highlight-note"
                    className="resize-none rounded-control border border-border bg-bg p-2 text-sm leading-5 text-text outline-none placeholder:text-text-3 focus:border-accent" />
            </label>
            {dirty && (
                <button type="button" onClick={() => void save()} disabled={saving} data-testid="book-highlight-note-save"
                    className="h-8 self-end rounded-[8px] bg-accent px-3 text-[13px] font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-60">
                    {saving ? t("NotebookStudyWorking") : t("NotebookBookNoteSave")}
                </button>
            )}
            <div className="flex flex-wrap items-center gap-0.5 border-t border-border pt-1.5">
                <ToolButton onClick={actions.onAsk} testId="book-highlight-ask"><MessageSquareText size={14} aria-hidden="true" />{t("NotebookBookAsk")}</ToolButton>
                <ToolButton onClick={actions.onToNotes} testId="book-highlight-to-notes"><FileText size={14} aria-hidden="true" />{t("NotebookBookToNotes")}</ToolButton>
                <span className="flex-1" />
                <button type="button" onClick={actions.onDelete} data-testid="book-highlight-delete"
                    aria-label={t("NotebookBookDelete")} title={t("NotebookBookDelete")}
                    className="flex h-8 w-8 items-center justify-center rounded-[8px] text-text-2 hover:bg-danger/10 hover:text-danger">
                    <Trash2 size={15} aria-hidden="true" />
                </button>
            </div>
        </div>
    );
}
