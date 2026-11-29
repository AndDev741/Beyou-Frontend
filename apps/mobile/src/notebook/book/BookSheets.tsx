import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check, Layers, MessageCircle, NotebookPen, PenLine, Search, StickyNote, Trash2, X } from 'lucide-react-native';
import {
  BOOK_QUICK_ACTIONS,
  HIGHLIGHT_COLORS,
  MAX_HIGHLIGHT_NOTE_LENGTH,
  type BookHighlight,
  type BookQuickAction,
  type BookSearchHit,
  type HighlightColor,
} from '@beyou/types/notebook/book';
import { searchBook } from '@beyou/api/notebook';
import { getFriendlyErrorMessage } from '@beyou/api/apiError';
import { QUICK_ACTION_LABEL_KEY, shortQuote } from '@beyou/state/notebook/bookReader';
import BottomSheet from '../../ui/BottomSheet';
import Button from '../../ui/Button';
import Input from '../../ui/Input';
import { notify } from '../../notify';
import { useBeyouTheme } from '../../theme/ThemeProvider';
import { HIGHLIGHT_SOLID } from './bookColors';
import { excerptParts, excerptText } from './excerpt';

/** The four colours as round swatches; the chosen one carries a check. */
function Swatches({
  value,
  onPick,
  testID,
}: {
  value?: HighlightColor;
  onPick: (color: HighlightColor) => void;
  testID: string;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row items-center gap-2">
      {HIGHLIGHT_COLORS.map((color) => (
        <Pressable
          key={color}
          onPress={() => onPick(color)}
          accessibilityRole="button"
          accessibilityLabel={t('NotebookBookHighlightIn', { color: t(`NotebookBookColor${color}`) })}
          accessibilityState={{ selected: value === color }}
          hitSlop={4}
          className="h-9 w-9 items-center justify-center rounded-full"
          style={{ backgroundColor: HIGHLIGHT_SOLID[color] }}
          testID={`${testID}-${color}`}
        >
          {value === color ? <Check size={16} color="white" strokeWidth={3} /> : null}
        </Pressable>
      ))}
    </View>
  );
}

function BarAction({
  label,
  Icon,
  onPress,
  busy,
  testID,
}: {
  label: string;
  Icon?: typeof Search;
  onPress: () => void;
  busy?: boolean;
  testID: string;
}) {
  const { theme } = useBeyouTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      className="h-10 flex-row items-center gap-1.5 rounded-[10px] border border-border bg-surface px-3"
      testID={testID}
    >
      {busy ? <ActivityIndicator size="small" color={theme.text} /> : Icon ? <Icon size={14} color={theme.text} /> : null}
      <Text className="text-[13px] font-semibold text-text">{label}</Text>
    </Pressable>
  );
}

/**
 * What to do with a selection, as a native bar under the book. The system's own selection menu
 * (Copy, Share…) stays above the text: a DOM component's web view offers no way to change it, so
 * this bar carries the reader's actions instead. Colours make a highlight; Note makes a yellow one
 * and opens its note; the rest ask the chat, quote the passage into the notes or make cards.
 */
export function SelectionBar({
  quote,
  onColor,
  onNote,
  onAsk,
  onQuickAction,
  onToNotes,
  onCards,
  cardsBusy,
  onClear,
}: {
  quote: string;
  onColor: (color: HighlightColor) => void;
  onNote: () => void;
  onAsk: () => void;
  onQuickAction: (action: BookQuickAction) => void;
  onToNotes: () => void;
  onCards: () => void;
  cardsBusy: boolean;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  return (
    <View
      className="gap-2.5 border-t border-border bg-surface pb-2 pt-2.5"
      accessibilityLabel={t('NotebookBookSelection')}
      testID="book-selection-bar"
    >
      <View className="flex-row items-center gap-3 px-3">
        <Text className="min-w-0 flex-1 text-[12.5px] italic text-text-2" numberOfLines={1}>
          {shortQuote(quote, 120)}
        </Text>
        <Pressable
          onPress={onClear}
          accessibilityRole="button"
          accessibilityLabel={t('NotebookMobileBookClearSelection')}
          hitSlop={8}
          className="h-8 w-8 items-center justify-center"
          testID="book-selection-clear"
        >
          <X size={18} color={theme.text2} />
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingHorizontal: 12, alignItems: 'center' }}>
        <Swatches onPick={onColor} testID="book-selection-color" />
        <BarAction label={t('NotebookBookNote')} Icon={StickyNote} onPress={onNote} testID="book-selection-note" />
        <BarAction label={t('NotebookBookAsk')} Icon={MessageCircle} onPress={onAsk} testID="book-selection-ask" />
        {BOOK_QUICK_ACTIONS.map((action) => (
          <BarAction
            key={action}
            label={t(QUICK_ACTION_LABEL_KEY[action])}
            onPress={() => onQuickAction(action)}
            testID={`book-selection-${action.toLowerCase()}`}
          />
        ))}
        <BarAction label={t('NotebookBookToNotes')} Icon={NotebookPen} onPress={onToNotes} testID="book-selection-notes" />
        <BarAction label={t('NotebookBookCards')} Icon={Layers} onPress={onCards} busy={cardsBusy} testID="book-selection-cards" />
      </ScrollView>
    </View>
  );
}

/**
 * One highlight, pressed in the book or picked in the list: its colour, its note, and asking the
 * chat about it, quoting it into the notes or deleting it.
 */
export function HighlightSheet({
  highlight,
  focusNote,
  onClose,
  onColor,
  onSaveNote,
  onAsk,
  onToNotes,
  onDelete,
}: {
  highlight: BookHighlight | null;
  focusNote: boolean;
  onClose: () => void;
  onColor: (color: HighlightColor) => void;
  onSaveNote: (note: string) => Promise<boolean>;
  onAsk: () => void;
  onToNotes: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const id = highlight?.id;

  useEffect(() => {
    setNote(highlight?.note ?? '');
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setSaving(true);
    const saved = await onSaveNote(note.trim());
    setSaving(false);
    if (saved) notify.success(t('NotebookMobileBookNoteSaved'));
  };

  return (
    <BottomSheet visible={highlight !== null} onClose={onClose} dismissable={!saving}>
      {highlight ? (
        <View className="gap-3" testID="book-highlight-sheet">
          <View className="flex-row items-center justify-between">
            <Text accessibilityRole="header" className="text-[17px] font-bold text-text">{t('NotebookBookHighlightMenu')}</Text>
            <Text className="font-mono text-[12px] text-text-2">{t('NotebookBookPageShort', { page: highlight.pageNumber })}</Text>
          </View>
          <Text
            className="border-l-[3px] pl-3 text-[14px] italic leading-5 text-text-2"
            style={{ borderLeftColor: HIGHLIGHT_SOLID[highlight.color] }}
            numberOfLines={4}
          >
            {highlight.quote}
          </Text>
          <Swatches value={highlight.color} onPick={onColor} testID="book-highlight-color" />
          <Input
            value={note}
            onChangeText={setNote}
            multiline
            compact
            autoFocus={focusNote}
            maxLength={MAX_HIGHLIGHT_NOTE_LENGTH}
            placeholder={t('NotebookBookNotePlaceholder')}
            accessibilityLabel={t('NotebookBookNotePlaceholder')}
            testID="book-highlight-note"
          />
          <Button
            text={t('NotebookBookNoteSave')}
            mode="tonal"
            size="block"
            submitting={saving}
            disabled={note.trim() === (highlight.note ?? '')}
            onPress={() => void save()}
            testID="book-highlight-note-save"
          />
          <View className="flex-row flex-wrap gap-2">
            <BarAction label={t('NotebookBookAsk')} Icon={MessageCircle} onPress={onAsk} testID="book-highlight-ask" />
            <BarAction label={t('NotebookBookToNotes')} Icon={NotebookPen} onPress={onToNotes} testID="book-highlight-notes" />
            <Pressable
              onPress={onDelete}
              accessibilityRole="button"
              className="h-10 flex-row items-center gap-1.5 rounded-[10px] px-3"
              testID="book-highlight-delete"
            >
              <Trash2 size={14} color={theme.danger} />
              <Text className="text-[13px] font-semibold text-danger">{t('NotebookBookDelete')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </BottomSheet>
  );
}

/** The book's highlights page by page; a tap goes to the passage, the pencil edits it. */
export function HighlightsSheet({
  visible,
  highlights,
  onClose,
  onJump,
  onEdit,
}: {
  visible: boolean;
  highlights: BookHighlight[];
  onClose: () => void;
  onJump: (highlight: BookHighlight) => void;
  onEdit: (highlight: BookHighlight) => void;
}) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <View className="gap-3" style={{ flexShrink: 1 }} testID="book-highlights-sheet">
        <Text accessibilityRole="header" className="text-[17px] font-bold text-text">{t('NotebookBookTabHighlights')}</Text>
        {highlights.length === 0 ? (
          <Text className="text-[13px] leading-[18px] text-text-2" testID="book-highlights-empty">{t('NotebookBookHighlightsEmpty')}</Text>
        ) : (
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 6 }}>
            {highlights.map((highlight) => (
              <View key={highlight.id} className="flex-row items-center gap-2 rounded-xl border border-border bg-surface pl-3" testID="book-highlights-item">
                <Pressable
                  onPress={() => onJump(highlight)}
                  accessibilityRole="button"
                  accessibilityLabel={t('NotebookBookOpenAtPage', { page: highlight.pageNumber })}
                  className="min-w-0 flex-1 flex-row items-start gap-2.5 py-2.5"
                >
                  <View className="mt-1.5 h-2.5 w-2.5 rounded-full" style={{ backgroundColor: HIGHLIGHT_SOLID[highlight.color] }} />
                  <View className="min-w-0 flex-1 gap-0.5">
                    <Text className="text-[13.5px] leading-[19px] text-text" numberOfLines={3}>{highlight.quote}</Text>
                    {highlight.note ? (
                      <Text className="text-[12.5px] leading-[17px] text-text-2" numberOfLines={2}>{highlight.note}</Text>
                    ) : null}
                    <Text className="font-mono text-[11px] text-text-3">{t('NotebookBookPageShort', { page: highlight.pageNumber })}</Text>
                  </View>
                </Pressable>
                <Pressable
                  onPress={() => onEdit(highlight)}
                  accessibilityRole="button"
                  accessibilityLabel={t('NotebookMobileBookEditHighlight')}
                  className="h-11 w-11 items-center justify-center"
                  testID="book-highlights-edit"
                >
                  <PenLine size={16} color={theme.text2} />
                </Pressable>
              </View>
            ))}
          </ScrollView>
        )}
      </View>
    </BottomSheet>
  );
}

/** Search inside the book (the server's index of its passages); a result goes to its page. */
export function SearchSheet({
  visible,
  sourceId,
  onClose,
  onJump,
}: {
  visible: boolean;
  sourceId: string;
  onClose: () => void;
  onJump: (page: number, flashText: string) => void;
}) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<BookSearchHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [short, setShort] = useState(false);

  const search = async () => {
    const q = query.trim();
    if (q.length < 2) {
      setShort(true);
      return;
    }
    setShort(false);
    setBusy(true);
    const response = await searchBook(sourceId, q, t);
    setBusy(false);
    if (response.success) setHits(response.success);
    else notify.error(getFriendlyErrorMessage(t, response.error));
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} dismissable={!busy}>
      <View className="gap-3" style={{ flexShrink: 1 }} testID="book-search-sheet">
        <Text accessibilityRole="header" className="text-[17px] font-bold text-text">{t('NotebookBookSearch')}</Text>
        <View className="flex-row items-center gap-2">
          <View className="flex-1">
            <Input
              value={query}
              onChangeText={setQuery}
              compact
              autoFocus
              maxLength={200}
              returnKeyType="search"
              onSubmitEditing={() => void search()}
              placeholder={t('NotebookBookSearchPlaceholder')}
              accessibilityLabel={t('NotebookBookSearch')}
              testID="book-search-input"
            />
          </View>
          <Pressable
            onPress={() => void search()}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={t('NotebookBookSearchGo')}
            className="h-11 w-11 items-center justify-center rounded-full bg-accent"
            testID="book-search-go"
          >
            {busy ? <ActivityIndicator size="small" color={theme.onAccent} /> : <Search size={17} color={theme.onAccent} />}
          </Pressable>
        </View>
        {short ? <Text className="text-[12.5px] text-text-2">{t('NotebookBookSearchShort')}</Text> : null}
        {hits && hits.length === 0 ? (
          <Text className="text-[13px] text-text-2" testID="book-search-none">{t('NotebookBookSearchNone')}</Text>
        ) : null}
        {hits && hits.length > 0 ? (
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
            {hits.map((hit) => (
              <Pressable
                key={hit.chunkId}
                onPress={() => onJump(hit.pageNumber, excerptText(hit.excerpt))}
                accessibilityRole="button"
                className="gap-0.5 rounded-xl border border-border bg-surface px-3 py-2.5"
                testID="book-search-result"
              >
                <Text className="font-mono text-[11px] text-accent">{t('NotebookBookPageShort', { page: hit.pageNumber })}</Text>
                <Text className="text-[13px] leading-[18px] text-text-2" numberOfLines={4}>
                  {excerptParts(hit.excerpt).map((part, i) =>
                    part.match ? (
                      <Text key={i} className="font-semibold text-text">{part.text}</Text>
                    ) : (
                      part.text
                    ),
                  )}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </View>
    </BottomSheet>
  );
}
