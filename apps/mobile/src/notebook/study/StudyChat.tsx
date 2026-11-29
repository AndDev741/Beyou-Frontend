import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useDispatch } from 'react-redux';
import { useRouter } from 'expo-router';
import { BookOpen, FileText, Layers, Lightbulb, Send, Trash2, X } from 'lucide-react-native';
import { appendDiagramToPage, appendToPage, askStudyQuestion, clearStudyChat, generateCards } from '@beyou/api/notebook';
import { getFriendlyErrorMessage } from '@beyou/api/apiError';
import { enterNotebookPage } from '@beyou/state';
import { canReadSource, shortQuote } from '@beyou/state/notebook/bookReader';
import type { PassageRef } from '@beyou/types/notebook/book';
import type { ChatMessage, Citation, NotebookSource } from '@beyou/types/notebook/notebook';
import AgentMarkdown from '../../ui/agent/AgentMarkdown';
import DeleteModal from '../../ui/DeleteModal';
import DiagramCard from '../diagram/DiagramCard';
import { bookRoute } from '../book/bookRoute';
import type { PassageHandOff } from '../book/passageHandOff';
import { notify } from '../../notify';
import { useBeyouTheme } from '../../theme/ThemeProvider';
import type { AppDispatch } from '../../store';

/**
 * Markdown from the study AI as the phone's markdown view reads it: that view has no headings, so
 * a heading line becomes a bold one rather than showing its #s.
 */
export function studyMarkdown(markdown: string): string {
  return markdown.replace(/^#{1,6}\s+(.+)$/gm, '**$1**');
}

/**
 * The study room's conversation on the phone: questions about this page, answered from its notes
 * and the sources it reads, each point numbered back to where it came from, listed under the
 * answer. An answer can be saved to the end of the page, or turned into cards. An answer the tutor
 * drew a diagram for carries it as a card under the text, with its own "Save to page".
 *
 * A passage picked in the book reader arrives as `incoming` (see passageHandOff): "Ask" attaches it
 * above the input until the next question goes, a quick action sends its message with it at once.
 * A question asked about a passage shows the quote over its bubble. Citations of a book the server
 * keeps the file of open the reader at the cited page.
 */
export default function StudyChat({
  pageId,
  initialMessages,
  sources = [],
  incoming = null,
  onIncomingTaken,
  onCardsMade,
}: {
  pageId: string;
  initialMessages: ChatMessage[];
  /** The room's sources, to know which cited books can be opened. */
  sources?: NotebookSource[];
  incoming?: PassageHandOff | null;
  onIncomingTaken?: (nonce: number) => void;
  onCardsMade: () => void;
}) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [input, setInput] = useState('');
  const [attached, setAttached] = useState<PassageRef | null>(null);
  const [pending, setPending] = useState<{ text: string; passage: PassageRef | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const scroll = useRef<ScrollView>(null);

  useEffect(() => setMessages(initialMessages), [initialMessages]);

  const readable = new Set(sources.filter(canReadSource).map((source) => source.id));
  const openBook = (sourceId: string, page: number | null, flash?: string) =>
    router.push(bookRoute({ pageId, sourceId, page, flash, fromStudy: true }));

  /**
   * One question to the tutor, with the passage it is about if any. `fromInput` puts the text back
   * in the box when the question fails; a quick action's message never touches the box.
   */
  const send = async (text: string, passage: PassageRef | null, fromInput: boolean) => {
    if (!text || pending) return;
    setPending({ text, passage });
    if (fromInput) setInput('');
    const response = await askStudyQuestion(
      pageId,
      text,
      t,
      passage ? { sourceId: passage.sourceId, pageNumber: passage.pageNumber, text: passage.text } : undefined,
    );
    setPending(null);
    if (response.success) {
      // An older server does not echo the passage: the question shows the one that was sent.
      const question = passage && !response.success.question.passage ? { ...response.success.question, passage } : response.success.question;
      setMessages((current) => [...current, question, response.success!.answer]);
      if (fromInput) setAttached(null);
    } else {
      notify.error(getFriendlyErrorMessage(t, response.error));
      if (fromInput) setInput(text);
    }
  };

  const ask = () => send(input.trim(), attached, true);

  // A passage from the reader: attached, or sent at once with a quick action's message.
  useEffect(() => {
    if (!incoming) return;
    onIncomingTaken?.(incoming.nonce);
    if (incoming.message) void send(incoming.message, incoming.passage, false);
    else setAttached(incoming.passage);
  }, [incoming?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveToPage = async (message: ChatMessage) => {
    setBusy(`save-${message.id}`);
    const response = await appendToPage(pageId, message.content, t);
    setBusy(null);
    if (response.success) notify.success(t('NotebookStudySavedToPage'));
    else notify.error(getFriendlyErrorMessage(t, response.error));
  };

  /**
   * The answer's diagram, appended to the page as a diagram block. The server answers with the
   * page, which goes into the store so the page screen behind shows the block at once.
   */
  const saveDiagram = async (message: ChatMessage) => {
    if (!message.diagram) return;
    setBusy(`diagram-${message.id}`);
    const response = await appendDiagramToPage(pageId, message.diagram, t);
    setBusy(null);
    if (response.success) {
      dispatch(enterNotebookPage(response.success));
      notify.success(t('DiagramSaved', { title: response.success.title }));
    } else {
      notify.error(getFriendlyErrorMessage(t, response.error));
    }
  };

  const makeCards = async (message: ChatMessage) => {
    setBusy(`cards-${message.id}`);
    const response = await generateCards(pageId, { text: message.content, count: 3 }, t);
    setBusy(null);
    if (!response.success) {
      notify.error(getFriendlyErrorMessage(t, response.error));
      return;
    }
    notify.success(t('NotebookStudyCardsMade', { count: response.success.length }));
    onCardsMade();
  };

  const clear = async () => {
    const response = await clearStudyChat(pageId, t);
    setConfirmClear(false);
    if (response.error) {
      notify.error(getFriendlyErrorMessage(t, response.error));
      return;
    }
    setMessages([]);
  };

  return (
    <View className="flex-1">
      <ScrollView
        ref={scroll}
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 12 }}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        testID="study-chat"
      >
        {messages.length === 0 && !pending ? (
          <Text className="text-center text-[14px] leading-5 text-text-2" testID="study-chat-empty">
            {t('NotebookStudyChatEmpty')}
          </Text>
        ) : null}
        {messages.length > 0 ? (
          <Pressable
            onPress={() => setConfirmClear(true)}
            accessibilityRole="button"
            className="h-9 flex-row items-center gap-1.5 self-end px-2"
            testID="study-chat-clear"
          >
            <Trash2 size={14} color={theme.text3} />
            <Text className="text-[12.5px] text-text-3">{t('NotebookStudyClearChat')}</Text>
          </Pressable>
        ) : null}
        {messages.map((message) =>
          message.role === 'USER' ? (
            <View key={message.id} className="max-w-[82%] gap-1.5 self-end" testID="study-question">
              {message.passage ? (
                <PassageQuote passage={message.passage} onOpen={readable.has(message.passage.sourceId) ? openBook : undefined} />
              ) : null}
              <View className="self-end rounded-2xl rounded-br-md bg-accent px-3.5 py-2.5">
                <Text className="text-[14px] leading-5 text-on-accent">{message.content}</Text>
              </View>
            </View>
          ) : (
            <View key={message.id} className="gap-2" testID="study-answer">
              <View className="max-w-[94%] gap-2.5 self-start rounded-2xl rounded-bl-md border border-border bg-surface px-3.5 py-3">
                <AgentMarkdown text={studyMarkdown(message.content)} />
                <View className="flex-row flex-wrap gap-1.5">
                  <ActionChip
                    Icon={FileText}
                    label={t('NotebookStudySaveToPage')}
                    busy={busy === `save-${message.id}`}
                    onPress={() => void saveToPage(message)}
                    testID="study-save-to-page"
                  />
                  <ActionChip
                    Icon={Layers}
                    label={t('NotebookStudyMakeCards')}
                    tint={theme.xp}
                    busy={busy === `cards-${message.id}`}
                    onPress={() => void makeCards(message)}
                    testID="study-make-cards"
                  />
                </View>
              </View>
              {message.diagram ? (
                <DiagramCard
                  spec={message.diagram}
                  source={message.citations.length > 0 ? 'notes' : 'ai'}
                  onSave={() => void saveDiagram(message)}
                  saving={busy === `diagram-${message.id}`}
                  testID="study-diagram"
                />
              ) : null}
              <Citations citations={message.citations} readable={readable} onOpen={openBook} />
            </View>
          ),
        )}
        {pending ? (
          <>
            <View className="max-w-[82%] gap-1.5 self-end">
              {pending.passage ? <PassageQuote passage={pending.passage} /> : null}
              <View className="self-end rounded-2xl rounded-br-md bg-accent px-3.5 py-2.5">
                <Text className="text-[14px] leading-5 text-on-accent">{pending.text}</Text>
              </View>
            </View>
            <View className="flex-row items-center gap-2 self-start px-1" testID="study-thinking">
              <ActivityIndicator size="small" color={theme.accent} />
              <Text className="text-[13px] text-text-2">{t('NotebookStudyThinking')}</Text>
            </View>
          </>
        ) : null}
      </ScrollView>

      {attached ? (
        <View className="flex-row items-center gap-2 border-t border-border bg-surface px-3 pt-2.5" testID="study-passage-chip">
          <View className="min-w-0 flex-1 flex-row items-center gap-2 rounded-[10px] bg-accent-soft py-1.5 pl-2.5 pr-1">
            <BookOpen size={13} color={theme.accent} />
            <View className="min-w-0 flex-1">
              <Text className="text-[11.5px] font-semibold text-accent" numberOfLines={1}>
                {t('NotebookBookPassageAbout', { page: attached.pageNumber })}
              </Text>
              <Text className="text-[12px] italic text-text-2" numberOfLines={1}>{shortQuote(attached.text)}</Text>
            </View>
            <Pressable
              onPress={() => setAttached(null)}
              accessibilityRole="button"
              accessibilityLabel={t('NotebookBookPassageRemove')}
              hitSlop={6}
              className="h-8 w-8 items-center justify-center"
              testID="study-passage-remove"
            >
              <X size={15} color={theme.text2} />
            </Pressable>
          </View>
        </View>
      ) : null}
      <View className={`flex-row items-center gap-2 bg-surface px-3 py-2.5 ${attached ? '' : 'border-t border-border'}`}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder={t('NotebookStudyAskPlaceholder')}
          placeholderTextColor={theme.text3}
          accessibilityLabel={t('NotebookStudyAskPlaceholder')}
          multiline
          maxLength={2000}
          className="max-h-28 min-h-[46px] flex-1 rounded-[23px] border border-border bg-bg px-4 py-3 text-[14px] text-text"
          testID="study-input"
        />
        <Pressable
          onPress={() => void ask()}
          disabled={!input.trim() || !!pending}
          accessibilityRole="button"
          accessibilityLabel={t('NotebookStudySend')}
          className={`h-[46px] w-[46px] items-center justify-center rounded-full bg-accent ${!input.trim() || pending ? 'opacity-50' : ''}`}
          testID="study-send"
        >
          <Send size={18} color={theme.onAccent} />
        </Pressable>
      </View>

      <DeleteModal
        visible={confirmClear}
        deletePhrase={t('NotebookStudyClearChatTitle')}
        name={t('NotebookStudyChat')}
        detail={t('NotebookStudyClearChatBody')}
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => void clear()}
        testID="study-clear-modal"
      />
    </View>
  );
}

/** The passage a question was asked about, over its bubble. Opens the book there when it can. */
function PassageQuote({
  passage,
  onOpen,
}: {
  passage: PassageRef;
  onOpen?: (sourceId: string, page: number, flash?: string) => void;
}) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  const body = (
    <>
      <Text className="text-[12.5px] italic leading-[18px] text-text-2" numberOfLines={3}>{`“${shortQuote(passage.text, 200)}”`}</Text>
      <View className="flex-row items-center gap-1">
        <BookOpen size={11} color={onOpen ? theme.accent : theme.text3} />
        <Text className={`text-[11px] font-semibold ${onOpen ? 'text-accent' : 'text-text-3'}`} numberOfLines={1}>
          {t('NotebookBookQuoteFrom', { title: passage.sourceTitle || t('NotebookBookUntitled'), page: passage.pageNumber })}
        </Text>
      </View>
    </>
  );
  const className = 'gap-1 self-end rounded-xl border border-border bg-surface px-3 py-2';
  return onOpen ? (
    <Pressable
      onPress={() => onOpen(passage.sourceId, passage.pageNumber, passage.text)}
      accessibilityRole="link"
      accessibilityLabel={t('NotebookBookOpenPassage')}
      className={className}
      testID="study-question-passage"
    >
      {body}
    </Pressable>
  ) : (
    <View className={className} testID="study-question-passage">
      {body}
    </View>
  );
}

/**
 * Where each numbered point came from: the note or the source, and the page in a PDF. An answer
 * with none came from the tutor's own knowledge, and says so. A cited page of a book the server
 * keeps opens the reader there.
 */
function Citations({
  citations,
  readable,
  onOpen,
}: {
  citations: Citation[];
  readable: Set<string>;
  onOpen: (sourceId: string, page: number | null, flash?: string) => void;
}) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  if (citations.length === 0) {
    return (
      <View className="flex-row items-center gap-1.5 self-start rounded-full bg-surface-2 px-2.5 py-1" testID="study-answer-general">
        <Lightbulb size={12} color={theme.text2} />
        <Text className="text-[11.5px] font-semibold text-text-2">{t('NotebookStudyGeneralKnowledge')}</Text>
      </View>
    );
  }
  return (
    <View className="gap-1 px-1" testID="study-citations">
      {citations.map((citation) => {
        const label = citation.pageNumber ? `${citation.title}, p. ${citation.pageNumber}` : citation.title;
        const sourceId = citation.kind === 'SOURCE' ? citation.sourceId : null;
        if (sourceId && readable.has(sourceId)) {
          return (
            <Pressable
              key={citation.n}
              onPress={() => onOpen(sourceId, citation.pageNumber, citation.excerpt)}
              accessibilityRole="link"
              accessibilityLabel={citation.pageNumber ? t('NotebookBookOpenAtPage', { page: citation.pageNumber }) : label}
              className="flex-row items-center gap-1.5 py-0.5"
              testID="study-citation-open"
            >
              <Text className="min-w-0 flex-shrink text-[12px] leading-[17px] text-text-2" numberOfLines={2}>
                <Text className="font-mono-semibold text-[11px] text-accent">{`${citation.n} `}</Text>
                <Text className="text-accent underline">{label}</Text>
              </Text>
              <BookOpen size={12} color={theme.accent} />
            </Pressable>
          );
        }
        return (
          <Text key={citation.n} className="text-[12px] leading-[17px] text-text-2" numberOfLines={2}>
            <Text className="font-mono-semibold text-[11px] text-accent">{`${citation.n} `}</Text>
            {label}
          </Text>
        );
      })}
    </View>
  );
}

function ActionChip({
  Icon,
  label,
  tint,
  busy,
  onPress,
  testID,
}: {
  Icon: typeof FileText;
  label: string;
  tint?: string;
  busy: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { theme } = useBeyouTheme();
  const color = tint ?? theme.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      className="h-9 flex-row items-center gap-1.5 rounded-[9px] border border-border bg-surface px-2.5"
      testID={testID}
    >
      {busy ? <ActivityIndicator size="small" color={color} /> : <Icon size={13} color={color} />}
      <Text className="text-[12px] font-semibold" style={{ color }}>{label}</Text>
    </Pressable>
  );
}
