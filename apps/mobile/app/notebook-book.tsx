import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDispatch } from 'react-redux';
import { ChevronLeft, Highlighter, Search } from 'lucide-react-native';
import type { DocumentInfo, ReaderErrorCode, ReaderGoTo, ReaderSelection } from '@beyou/book-reader';
import type { BookHighlight, BookQuickAction, HighlightColor, PassageRef } from '@beyou/types/notebook/book';
import type { NotebookSource } from '@beyou/types/notebook/notebook';
import { appendBookQuote, generateCards, getBookFileUrl, getPage, getSources, saveReadingPage } from '@beyou/api/notebook';
import { getFriendlyErrorMessage } from '@beyou/api/apiError';
import { enterNotebookPage } from '@beyou/state';
import { QUICK_ACTION_MESSAGE_KEY, canReadSource, cleanQuote, pageLabelFor } from '@beyou/state/notebook/bookReader';
import Button from '../src/ui/Button';
import BookReaderDom from '../src/notebook/book/BookReaderDom';
import type { BookReaderHandle, BookReaderStrings } from '../src/notebook/book/bookBridge';
import { readerCssVars } from '../src/notebook/book/bookColors';
import { HighlightSheet, HighlightsSheet, SearchSheet, SelectionBar } from '../src/notebook/book/BookSheets';
import { handOffPassage } from '../src/notebook/book/passageHandOff';
import { useBookHighlights } from '../src/notebook/book/useBookHighlights';
import { resolvePhotoUrl } from '../src/lib/photoUrl';
import { notify } from '../src/notify';
import { useBeyouTheme } from '../src/theme/ThemeProvider';
import type { AppDispatch } from '../src/store';

/** How long the page has to stay put before it is saved as where the person stopped. */
const SAVE_PAGE_DELAY_MS = 3000;

type FileLink = { url: string; expiresAt: number };

let nonces = 0;
const nextNonce = () => ++nonces;

/**
 * A book from the study room's sources, read on the phone: the PDF full screen in a web view
 * (BookReaderDom, @beyou/book-reader inside), a bar on top with the page, search and the
 * highlights, and a native bar at the bottom while text is selected.
 *
 * The file streams straight from the server through a signed link the reader fetches in ranges.
 * The link lasts hours; a reader that fails to load gets a fresh one once before it says so.
 * Questions about a passage go back to the room's chat (passageHandOff). Full screen and outside
 * the `(app)` group, like the editor.
 */
export default function NotebookBookScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { theme } = useBeyouTheme();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0 };
  const params = useLocalSearchParams<{ pageId: string; sourceId: string; page?: string; flash?: string; from?: string }>();
  const { pageId, sourceId } = params;
  const fromStudy = params.from === 'study';

  const [source, setSource] = useState<NotebookSource | null>(null);
  const [missing, setMissing] = useState(false);
  const [file, setFile] = useState<FileLink | null>(null);
  const [fileFailed, setFileFailed] = useState(false);
  const [readerError, setReaderError] = useState<ReaderErrorCode | null>(null);
  const [page, setPage] = useState(0);
  const [pageCount, setPageCount] = useState(0);
  const [labels, setLabels] = useState<string[] | null>(null);
  const [goTo, setGoTo] = useState<ReaderGoTo | undefined>(() => {
    const wanted = Number(params.page);
    return params.flash && Number.isInteger(wanted) && wanted >= 1 ? { page: wanted, flashText: params.flash, nonce: nextNonce() } : undefined;
  });
  const [selection, setSelection] = useState<ReaderSelection | null>(null);
  const [pressed, setPressed] = useState<{ id: string; focusNote: boolean } | null>(null);
  const [sheet, setSheet] = useState<'search' | 'highlights' | null>(null);
  const [cardsBusy, setCardsBusy] = useState(false);
  const reader = useRef<BookReaderHandle>(null);
  const retried = useRef(false);
  const { highlights, create, update, remove } = useBookHighlights(sourceId);

  // --- The source and its file link ------------------------------------------------------------
  useEffect(() => {
    if (!pageId || !sourceId) return;
    let alive = true;
    void getSources(pageId, t).then((response) => {
      if (!alive) return;
      const found = response.success?.find((s) => s.id === sourceId) ?? null;
      if (found && canReadSource(found)) setSource(found);
      else {
        setMissing(true);
        if (response.error) notify.error(getFriendlyErrorMessage(t, response.error));
      }
    });
    return () => {
      alive = false;
    };
  }, [pageId, sourceId]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchLink = useCallback(async () => {
    if (!sourceId) return;
    setFileFailed(false);
    const response = await getBookFileUrl(sourceId, t);
    if (response.success) {
      setReaderError(null);
      setFile({ url: resolvePhotoUrl(response.success.url), expiresAt: Date.parse(response.success.expiresAt) || 0 });
    } else {
      setFileFailed(true);
      notify.error(getFriendlyErrorMessage(t, response.error));
    }
  }, [sourceId, t]);

  useEffect(() => {
    void fetchLink();
  }, [fetchLink]);

  // Where the book opens: the page asked for, else where the person stopped. Read once.
  const initialPage = useMemo(() => {
    const wanted = Number(params.page);
    if (Number.isInteger(wanted) && wanted >= 1) return wanted;
    return source?.readingPage && source.readingPage >= 1 ? source.readingPage : 1;
  }, [source?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- Reading position ----------------------------------------------------------------------
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unsaved = useRef<number | null>(null);
  const flushPage = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const value = unsaved.current;
    unsaved.current = null;
    if (value && sourceId) void saveReadingPage(sourceId, value, t);
  }, [sourceId, t]);

  useEffect(() => () => flushPage(), [flushPage]);

  const onPageChange = useCallback(
    async (next: number) => {
      setPage(next);
      unsaved.current = next;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(flushPage, SAVE_PAGE_DELAY_MS);
    },
    [flushPage],
  );

  const onDocumentLoaded = useCallback(async (info: DocumentInfo) => {
    setPageCount(info.pageCount);
    setLabels(info.pageLabels);
  }, []);

  const onError = useCallback(
    async (code: ReaderErrorCode) => {
      if (code === 'NO_TEXT') {
        notify.info(t('NotebookBookNoText'));
        return;
      }
      // Most often the link ran out (it lasts hours, a book can stay open longer). One new link,
      // then the error stays on screen with a button.
      if (!retried.current || (file && Date.now() >= file.expiresAt)) {
        retried.current = true;
        await fetchLink();
        return;
      }
      setReaderError(code);
    },
    [fetchLink, file, t],
  );

  // --- Selection and highlights --------------------------------------------------------------
  const clearSelection = () => {
    reader.current?.clearSelection?.();
    setSelection(null);
  };

  const passageOf = (pageNumber: number, text: string): PassageRef => ({
    sourceId: sourceId!,
    sourceTitle: source?.title ?? '',
    pageNumber,
    text: cleanQuote(text),
  });

  /** Back to the room's chat with the passage; a quick action's message is sent there at once. */
  const toChat = (passage: PassageRef, message?: string) => {
    flushPage();
    handOffPassage(pageId!, passage, message);
    if (fromStudy && router.canGoBack()) router.back();
    else router.replace({ pathname: '/notebook-study', params: { id: pageId } });
  };

  const highlightSelection = async (color: HighlightColor, openNote: boolean) => {
    if (!selection) return;
    const sel = selection;
    clearSelection();
    const made = await create({
      pageNumber: sel.pageNumber,
      rects: sel.rects,
      quote: cleanQuote(sel.quote),
      prefix: sel.prefix ? sel.prefix.slice(0, 200) : undefined,
      suffix: sel.suffix ? sel.suffix.slice(0, 200) : undefined,
      color,
    });
    if (made && openNote) setPressed({ id: made.id, focusNote: true });
  };

  const quoteToNotes = async (pageNumber: number, text: string, color?: HighlightColor) => {
    if (!pageId || !sourceId) return;
    const response = await appendBookQuote(pageId, { sourceId, pageNumber, text: cleanQuote(text), color }, t);
    if (response.success) {
      dispatch(enterNotebookPage(response.success));
      notify.success(t('NotebookBookQuoteAdded'));
    } else {
      notify.error(getFriendlyErrorMessage(t, response.error));
    }
  };

  const cardsFrom = async (text: string) => {
    if (!pageId) return;
    setCardsBusy(true);
    const response = await generateCards(pageId, { text: cleanQuote(text), count: 3 }, t);
    setCardsBusy(false);
    if (!response.success) {
      notify.error(getFriendlyErrorMessage(t, response.error));
      return;
    }
    notify.success(t('NotebookStudyCardsMade', { count: response.success.length }));
    clearSelection();
    // The page's card count changed: the screens behind read it again.
    const fresh = await getPage(pageId, t);
    if (fresh.success) dispatch(enterNotebookPage(fresh.success));
  };

  const jump = (target: number, flashText?: string) => setGoTo({ page: target, flashText, nonce: nextNonce() });

  const pressedHighlight: BookHighlight | null = pressed ? highlights.find((h) => h.id === pressed.id) ?? null : null;

  // --- Reader props ----------------------------------------------------------------------------
  const readerHighlights = useMemo(
    () => highlights.map((h) => ({ id: h.id, pageNumber: h.pageNumber, rects: h.rects, color: h.color, hasNote: !!h.note })),
    [highlights],
  );
  const strings = useMemo<BookReaderStrings>(
    () => ({ loading: t('NotebookBookLoading'), pageAria: t('NotebookBookPageAria', { page: '{{page}}' }) }),
    [t],
  );
  const cssVars = useMemo(() => readerCssVars(theme), [theme]);

  const close = () => {
    flushPage();
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/notebook-study', params: { id: pageId } });
  };

  const printed = page ? pageLabelFor(page, labels) : null;
  const title = source?.title || t('NotebookBookUntitled');

  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top, paddingBottom: selection ? 0 : insets.bottom }} testID="book-screen">
      <View className="flex-row items-center gap-1 border-b border-border px-1.5 pb-1.5 pt-1">
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={t('NotebookMobileBack')} className="h-11 w-11 items-center justify-center" testID="book-back">
          <ChevronLeft size={22} color={theme.text} />
        </Pressable>
        <View className="min-w-0 flex-1">
          <Text accessibilityRole="header" className="text-[15px] font-bold text-text" numberOfLines={1}>{title}</Text>
          {page > 0 ? (
            <Text
              className="font-mono text-[11.5px] text-text-2"
              numberOfLines={1}
              accessibilityLabel={t('NotebookMobileBookPageOf', { page, count: pageCount || page })}
              testID="book-page-indicator"
            >
              {pageCount ? `${page} / ${pageCount}` : String(page)}
              {printed ? ` · ${t('NotebookBookPrintedPage', { label: printed })}` : ''}
            </Text>
          ) : null}
        </View>
        <Pressable
          onPress={() => setSheet('search')}
          disabled={!source}
          accessibilityRole="button"
          accessibilityLabel={t('NotebookBookSearch')}
          className="h-11 w-11 items-center justify-center"
          testID="book-search"
        >
          <Search size={19} color={theme.text} />
        </Pressable>
        <Pressable
          onPress={() => setSheet('highlights')}
          accessibilityRole="button"
          accessibilityLabel={t('NotebookBookTabHighlights')}
          className="h-11 min-w-[44px] flex-row items-center justify-center gap-1 px-1"
          testID="book-highlights"
        >
          <Highlighter size={19} color={theme.text} />
          {highlights.length > 0 ? <Text className="font-mono text-[11px] text-text-2">{highlights.length}</Text> : null}
        </Pressable>
      </View>

      <View className="flex-1">
        {missing ? (
          <View className="flex-1 items-center justify-center gap-3 px-8" testID="book-missing">
            <Text className="text-center text-[15px] leading-[21px] text-text-2">{t('NotebookMobileBookMissing')}</Text>
            <Button text={t('NotebookMobileBack')} mode="tonal" size="auto" onPress={close} />
          </View>
        ) : readerError || fileFailed ? (
          <View className="flex-1 items-center justify-center gap-3 px-8" testID="book-error">
            <Text className="text-center text-[15px] leading-[21px] text-text-2">{t('NotebookBookLoadFailed')}</Text>
            <Button
              text={t('NotebookBookRetry')}
              mode="tonal"
              size="auto"
              onPress={() => {
                retried.current = false;
                void fetchLink();
              }}
              testID="book-retry"
            />
          </View>
        ) : source && file ? (
          <BookReaderDom
            ref={reader}
            fileUrl={file.url}
            initialPage={page || initialPage}
            highlights={readerHighlights}
            goTo={goTo}
            strings={strings}
            cssVars={cssVars}
            onDocumentLoaded={onDocumentLoaded}
            onPageChange={onPageChange}
            onSelection={async (next) => setSelection(next && next.quote.trim() ? next : null)}
            onHighlightPress={async (id) => {
              clearSelection();
              setPressed({ id, focusNote: false });
            }}
            onError={onError}
            dom={{ style: { flex: 1, backgroundColor: theme.bg }, containerStyle: { flex: 1 } }}
          />
        ) : (
          <View className="flex-1 items-center justify-center" testID="book-loading">
            <ActivityIndicator color={theme.accent} />
          </View>
        )}
      </View>

      {selection ? (
        <View style={{ paddingBottom: insets.bottom }} className="bg-surface">
          <SelectionBar
            quote={selection.quote}
            onColor={(color) => void highlightSelection(color, false)}
            onNote={() => void highlightSelection('YELLOW', true)}
            onAsk={() => {
              const passage = passageOf(selection.pageNumber, selection.quote);
              clearSelection();
              toChat(passage);
            }}
            onQuickAction={(action: BookQuickAction) => {
              const passage = passageOf(selection.pageNumber, selection.quote);
              clearSelection();
              toChat(passage, t(QUICK_ACTION_MESSAGE_KEY[action]));
            }}
            onToNotes={() => {
              const sel = selection;
              clearSelection();
              void quoteToNotes(sel.pageNumber, sel.quote);
            }}
            onCards={() => void cardsFrom(selection.quote)}
            cardsBusy={cardsBusy}
            onClear={clearSelection}
          />
        </View>
      ) : null}

      <HighlightSheet
        highlight={pressedHighlight}
        focusNote={pressed?.focusNote ?? false}
        onClose={() => setPressed(null)}
        onColor={(color) => pressedHighlight && void update(pressedHighlight.id, { color })}
        onSaveNote={(note) => (pressedHighlight ? update(pressedHighlight.id, { note }) : Promise.resolve(false))}
        onAsk={() => {
          if (!pressedHighlight) return;
          setPressed(null);
          toChat(passageOf(pressedHighlight.pageNumber, pressedHighlight.quote));
        }}
        onToNotes={() => {
          if (!pressedHighlight) return;
          setPressed(null);
          void quoteToNotes(pressedHighlight.pageNumber, pressedHighlight.quote, pressedHighlight.color);
        }}
        onDelete={() => {
          if (!pressedHighlight) return;
          setPressed(null);
          void remove(pressedHighlight.id);
        }}
      />
      <HighlightsSheet
        visible={sheet === 'highlights'}
        highlights={highlights}
        onClose={() => setSheet(null)}
        onJump={(highlight) => {
          setSheet(null);
          jump(highlight.pageNumber, highlight.quote);
        }}
        onEdit={(highlight) => {
          setSheet(null);
          setPressed({ id: highlight.id, focusNote: false });
        }}
      />
      {sourceId ? (
        <SearchSheet
          visible={sheet === 'search'}
          sourceId={sourceId}
          onClose={() => setSheet(null)}
          onJump={(target, flashText) => {
            setSheet(null);
            jump(target, flashText);
          }}
        />
      ) : null}
    </View>
  );
}
