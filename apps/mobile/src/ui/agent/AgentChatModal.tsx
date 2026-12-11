import { useContext, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  History,
  Hourglass,
  Pencil,
  Plug,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import { useBeyouTheme } from '../../theme/ThemeProvider';
import { useKeyboardLift } from '../keyboard';
import IconTile from '../IconTile';
import AgentSegments from './AgentSegments';
import AgentPrivacyNotice from './AgentPrivacyNotice';
import type { AgentChatState } from './useAgentChat';
import { ModalToastHost } from '../BeyouToast';
import type { AppDispatch } from '../../store';
import ApprovalsTray from '../../connections/ApprovalsTray';
import ConnectedApps from '../../connections/ConnectedApps';
import {
  hasUnreadNote,
  markNoteSeen,
  pendingCount,
  selectConnections,
} from '../../connections/connectionsActions';
import { connectedNoticeSet } from '../../connections/connectionsSlice';

// The agent links web-canonical routes; the mobile dashboard lives at '/'.
const WEB_TO_MOBILE_ROUTE: Record<string, string> = { '/dashboard': '/' };

/** `/assistant`, whatever query or hash follows. The web answers that address; no screen here does. */
const isAssistantAddress = (path: string) => path.split(/[?#]/, 1)[0].replace(/\/+$/, '') === '/assistant';

// Sheet height from the mockup: nearly the whole screen, but with the top strip
// still visible — you never lose sight of where you came from.
// 92%: the conversation is the whole screen minus the edge that says "sheet".
// At 86% a strip of background was left doing nothing and fewer messages fit.
const SHEET_HEIGHT = '92%';

/**
 * The sheet's panes. The conversation and its history were the first two. "Waiting" is the
 * approval queue and "apps" is the Connected apps block: on the web the queue sits above the
 * thread and the block opens in a dialog, and a phone has no room for either beside the chat.
 */
export type AgentPane = 'thread' | 'history' | 'waiting' | 'apps';

interface AgentChatModalProps {
  visible: boolean;
  onClose: () => void;
  chat: AgentChatState;
  /**
   * The pane to show, from whoever opened the sheet. `seq` changes with every request, so
   * asking for the same pane twice still moves a sheet the person has since navigated in.
   */
  paneRequest?: { pane: AgentPane; seq: number };
}

/**
 * Chat surface behind the bottom bar's centre button: a sheet at 86% of the
 * screen (expandable to full height). Four panes: the thread, the conversation
 * history, what waits for the person's OK, and the connected apps. State lives
 * in useAgentChat (held by AgentWidget), so dismissing the sheet never loses
 * the conversation.
 */
export default function AgentChatModal({ visible, onClose, chat, paneRequest }: AgentChatModalProps) {
  const { t, i18n } = useTranslation();
  const { theme } = useBeyouTheme();
  const insets = useContext(SafeAreaInsetsContext);
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const dispatch = useDispatch<AppDispatch>();
  // Read, never fetched from here: whoever opens the sheet asks for the queue (AgentWidget).
  const outside = useSelector(selectConnections);
  const [pane, setPane] = useState<AgentPane>('thread');
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const scrollRef = useRef<ScrollView>(null);
  const { lift, onLayout } = useKeyboardLift();

  // Agent-suggested in-app link: the sheet covers the screen, so close first.
  //
  // A link to `/assistant` means this sheet. The server's hints linked it for "Waiting for you"
  // and for "Connected apps" while the web had a page by that name, the phone never had that
  // route, and stored replies keep the link. It stays in the sheet: the queue while something
  // waits (the hint that says "answer the waiting ones"), the connected apps otherwise (the
  // hint that says nothing is connected yet).
  const goToPage = (path: string) => {
    if (isAssistantAddress(path)) {
      setPane(pendingCount(outside) > 0 ? 'waiting' : 'apps');
      return;
    }
    onClose();
    router.push((WEB_TO_MOBILE_ROUTE[path] ?? path) as never);
  };

  const {
    chats, activeChat, activeChatId, messages, streamSegments, input, setInput,
    isSending, openChat, startNewChat, removeChat, renameChat, clearAllChats, send,
  } = chat;

  const submitRename = (chatId: string) => {
    const title = editingTitle;
    setEditingChatId(null);
    renameChat(chatId, title);
  };

  const confirmClearAll = () => {
    Alert.alert(t('ClearAllChats'), t('ClearAllChatsConfirm'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Delete'), style: 'destructive', onPress: () => clearAllChats() },
    ]);
  };

  const requestedPane = paneRequest?.pane ?? 'thread';
  const requestSeq = paneRequest?.seq ?? 0;
  useEffect(() => {
    if (visible) setPane(requestedPane);
  }, [visible, requestedPane, requestSeq]);

  const waiting = pendingCount(outside);
  const updatesChatId = outside.home?.proactive.updatesChatId ?? null;
  const unreadNote = hasUnreadNote(outside) && updatesChatId !== null;
  const readingNote = visible && pane === 'thread' && unreadNote && activeChatId === updatesChatId;

  // The note counts as read once its conversation is the one on screen, however the person
  // got there: the banner, the history list, or the sheet resuming it as the latest chat.
  useEffect(() => {
    if (readingNote) void dispatch(markNoteSeen(t));
  }, [readingNote, dispatch, t]);

  // "Google is connected" is said once. Sending a message or closing the sheet is the end of it.
  const connectedNotice = outside.connectedNotice;
  useEffect(() => {
    if (isSending && connectedNotice) dispatch(connectedNoticeSet(false));
  }, [isSending, connectedNotice, dispatch]);
  const closeSheet = () => {
    if (connectedNotice) dispatch(connectedNoticeSet(false));
    onClose();
  };

  // RN Modal mounts children even when hidden (and always under jest) — the
  // early return keeps the hidden tree out and closed-modal tests deterministic.
  if (!visible) return null;

  const formatDay = (iso: string) =>
    new Date(iso).toLocaleDateString(i18n.language, { day: '2-digit', month: 'short' });

  const confirmDelete = (chatId: string, title: string) => {
    Alert.alert(t('DeleteChat'), title, [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Delete'), style: 'destructive', onPress: () => removeChat(chatId) },
    ]);
  };

  // With Google connected and something switched on, the first screen talks about mail and
  // calendar. Until then it is the one it always was.
  const google = outside.connections?.google;
  const reachesGoogle = !!google?.connected && google.sources.some((source) => source.level !== 'OFF');
  const canConnect = !!outside.connections?.available && !!google && !google.connected;
  const suggestions = reachesGoogle
    ? [t('AssistantSuggestion1'), t('AssistantSuggestion2'), t('AssistantSuggestion3')]
    : [t('AgentSuggestion1'), t('AgentSuggestion2'), t('AgentSuggestion3')];
  const headerButton = 'h-9 w-9 items-center justify-center rounded-control active:bg-surface-2';
  // The thread's subject in mono, under the assistant's name (mockup): it is data,
  // not a title — the mono is what tells the two apart at a glance.
  const subject =
    pane === 'history'
      ? t('AgentChats')
      : pane === 'waiting'
        ? t('ApprovalsTitle')
        : pane === 'apps'
          ? t('ConnectionsTitle')
          : activeChat?.title;
  const sidePane = pane === 'waiting' || pane === 'apps';

  return (
    <Modal
      visible
      transparent
      // No slide under `prefers-reduced-motion`: the sheet arrives as a fade.
      animationType={reduceMotion ? 'fade' : 'slide'}
      onRequestClose={closeSheet}
    >
      <View
        className="flex-1 justify-end"
        onLayout={onLayout}
        style={{ paddingBottom: lift }}
        testID="agent-keyboard-avoider"
      >
        <Pressable
          accessibilityLabel={t('CloseAssistant')}
          onPress={closeSheet}
          style={StyleSheet.absoluteFill}
          className="bg-black/40"
          testID="agent-backdrop"
        />
        <View
          testID="agent-sheet"
          className="overflow-hidden rounded-t-frame border-t border-border bg-surface"
          // The navigation bar's inset only matters while the navigation bar is
          // visible. With the keyboard up it is behind the keyboard, and keeping its
          // padding leaves a strip of empty sheet under the composer — the same gap
          // this whole fix is about, seen from the inside.
          style={{ height: SHEET_HEIGHT, paddingBottom: lift > 0 ? 0 : (insets?.bottom ?? 0) }}
        >
          {/* Grabber: says "this is a sheet" before any gesture. */}
          <View className="items-center pt-2" aria-hidden>
            <View className="h-1 w-10 rounded-full bg-border" />
          </View>

          {/* Header */}
          <View className="flex-row items-center gap-2 border-b border-border px-3 py-2.5">
            {pane === 'history' ? (
              <Pressable
                accessibilityLabel={t('CloseHistory')}
                onPress={() => setPane('thread')}
                className={headerButton}
                testID="agent-history-back"
              >
                <ArrowLeft size={20} color={theme.text2} />
              </Pressable>
            ) : sidePane ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('AgentMobileBackToChat')}
                onPress={() => setPane('thread')}
                className={headerButton}
                testID="agent-pane-back"
              >
                <ArrowLeft size={20} color={theme.text2} />
              </Pressable>
            ) : (
              <IconTile size={32}>
                <Sparkles size={16} color={theme.accent} />
              </IconTile>
            )}
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-sm font-semibold text-text">
                {t('AiAssistant')}
              </Text>
              {subject ? (
                <Text numberOfLines={1} className="font-mono text-[10.5px] text-text-3">
                  {subject}
                </Text>
              ) : null}
            </View>

            {pane === 'thread' && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('ConnectionsOpen')}
                onPress={() => setPane('apps')}
                className={headerButton}
                testID="agent-apps"
              >
                <Plug size={18} color={theme.text2} />
              </Pressable>
            )}
            {pane === 'thread' && (
              <Pressable
                accessibilityLabel={t('ChatHistory')}
                onPress={() => setPane('history')}
                className={headerButton}
                testID="agent-history"
              >
                <History size={19} color={theme.text2} />
              </Pressable>
            )}
            <Pressable
              accessibilityLabel={t('NewChat')}
              onPress={() => {
                startNewChat();
                setPane('thread');
              }}
              className={headerButton}
              testID="agent-new-chat"
            >
              <Plus size={20} color={theme.text2} />
            </Pressable>
            <Pressable
              accessibilityLabel={t('CloseAssistant')}
              onPress={closeSheet}
              className={headerButton}
              testID="agent-close"
            >
              <X size={20} color={theme.text2} />
            </Pressable>
          </View>

          {pane === 'history' ? (
            <View className="flex-1">
              <ScrollView className="flex-1 p-2">
                {chats.length === 0 && (
                  <Text className="px-3 py-6 text-center text-sm text-text-2">
                    {t('NoChatsYet')}
                  </Text>
                )}
                {chats.map((item) => (
                  <View
                    key={item.id}
                    className={`flex-row items-center rounded-card ${
                      item.id === activeChatId ? 'bg-accent-soft' : ''
                    }`}
                  >
                    {editingChatId === item.id ? (
                      <TextInput
                        autoFocus
                        value={editingTitle}
                        onChangeText={setEditingTitle}
                        maxLength={255}
                        onSubmitEditing={() => submitRename(item.id)}
                        onBlur={() => submitRename(item.id)}
                        className="min-w-0 flex-1 rounded-control border border-border bg-surface px-3 py-2 text-sm text-text"
                        testID={`agent-rename-input-${item.id}`}
                      />
                    ) : (
                      <Pressable
                        onPress={() => {
                          openChat(item.id);
                          setPane('thread');
                        }}
                        className="min-w-0 flex-1 px-3 py-3"
                      >
                        <Text numberOfLines={1} className="text-sm font-medium text-text">
                          {item.title}
                        </Text>
                        <Text className="font-mono text-[11px] text-text-3">
                          {formatDay(item.updatedAt)}
                        </Text>
                      </Pressable>
                    )}
                    {editingChatId === item.id ? (
                      <Pressable
                        accessibilityLabel={t('SaveTitle')}
                        onPress={() => submitRename(item.id)}
                        className="mr-1 h-9 w-9 items-center justify-center rounded-control"
                      >
                        <Check size={17} color={theme.accent} />
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityLabel={t('RenameChat')}
                        onPress={() => {
                          setEditingChatId(item.id);
                          setEditingTitle(item.title);
                        }}
                        className="h-9 w-9 items-center justify-center rounded-control"
                        testID={`agent-rename-${item.id}`}
                      >
                        <Pencil size={15} color={theme.text3} />
                      </Pressable>
                    )}
                    <Pressable
                      accessibilityLabel={t('DeleteChat')}
                      onPress={() => confirmDelete(item.id, item.title)}
                      className="mr-1 h-9 w-9 items-center justify-center rounded-control"
                      testID={`agent-delete-${item.id}`}
                    >
                      <Trash2 size={16} color={theme.text3} />
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
              {chats.length > 0 && (
                <Pressable
                  accessibilityLabel={t('ClearAllChats')}
                  onPress={confirmClearAll}
                  className="m-2 flex-row items-center justify-center gap-2 rounded-card border border-border px-3 py-2.5 active:bg-danger/10"
                  testID="agent-clear-all"
                >
                  <Trash2 size={15} color={theme.danger} />
                  <Text className="text-sm text-danger">{t('ClearAllChats')}</Text>
                </Pressable>
              )}
            </View>
          ) : pane === 'waiting' ? (
            <ScrollView
              className="flex-1"
              contentContainerStyle={{ padding: 16, paddingBottom: 28 }}
              testID="agent-waiting-pane"
            >
              <ApprovalsTray full onInternalLink={goToPage} testID="agent-approvals" />
            </ScrollView>
          ) : pane === 'apps' ? (
            <ScrollView
              className="flex-1"
              contentContainerStyle={{ padding: 12, paddingBottom: 28 }}
              testID="agent-apps-pane"
            >
              {/* The sheet is a window of its own. Left open it would cover the screen Google
                  hands the person back to, so it closes as the browser takes over. */}
              <ConnectedApps onLeaving={closeSheet} testID="agent-connected-apps" />
            </ScrollView>
          ) : (
            <>
              {/* What is going on outside the conversation, above it: Google just connected,
                  a note the assistant left, things waiting for a yes or a no. Each is one row
                  and only there while it is true, so a quiet day costs the thread nothing. */}
              {outside.connectedNotice ? (
                <View
                  className="flex-row items-center gap-2 border-b border-border bg-accent-soft px-4 py-2.5"
                  testID="agent-connected-notice"
                >
                  <Check size={15} color={theme.accent} />
                  <Text className="min-w-0 flex-1 text-[13px] leading-[18px] text-text">
                    {t('AssistantConnectedOnce')}
                  </Text>
                </View>
              ) : null}
              {unreadNote && activeChatId !== updatesChatId ? (
                <View
                  className="flex-row items-center gap-2 border-b border-border px-4 py-1.5"
                  testID="agent-unread-note"
                >
                  <Text className="min-w-0 flex-1 text-[13px] leading-[18px] text-text">
                    {t('ProactiveUnreadBanner')}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      if (updatesChatId) openChat(updatesChatId);
                    }}
                    className="min-h-[36px] justify-center rounded-control px-2 active:bg-surface-2"
                    testID="agent-unread-open"
                  >
                    <Text className="text-[13px] font-semibold text-accent">{t('ProactiveUnreadOpen')}</Text>
                  </Pressable>
                </View>
              ) : null}
              {waiting > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setPane('waiting')}
                  className="min-h-[44px] flex-row items-center gap-2 border-b border-border px-4 active:bg-surface-2"
                  testID="agent-waiting-strip"
                >
                  <Hourglass size={15} color={theme.accent} />
                  <Text className="min-w-0 flex-1 text-[13px] font-semibold text-text">
                    {t('ApprovalsTitleCount', { count: waiting })}
                  </Text>
                  <ChevronRight size={16} color={theme.text3} />
                </Pressable>
              ) : null}

              {/* Messages / empty state */}
              {messages.length === 0 && !isSending ? (
                <View className="flex-1 items-center justify-center gap-3 px-6">
                  <IconTile size={56}>
                    <Sparkles size={24} color={theme.accent} />
                  </IconTile>
                  <Text className="text-center text-xl font-semibold text-text">
                    {t(reachesGoogle ? 'AssistantEmptyTitle' : 'AgentEmptyTitle')}
                  </Text>
                  <Text className="text-center text-sm text-text-2">
                    {t(reachesGoogle ? 'AssistantEmptySubtitle' : 'AgentEmptySubtitle')}
                  </Text>
                  <View className="mt-1 flex-row flex-wrap justify-center gap-2">
                    {suggestions.map((suggestion) => (
                      <Pressable
                        key={suggestion}
                        onPress={() => send(suggestion)}
                        accessibilityRole="button"
                        className="rounded-full border border-border px-3.5 py-1.5 active:bg-surface-2"
                      >
                        <Text className="text-sm text-text-2">{suggestion}</Text>
                      </Pressable>
                    ))}
                  </View>
                  {/* Not connected yet, and it could be: the one place a person who has never
                      heard of it finds out the assistant can read mail and calendar. */}
                  {canConnect ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setPane('apps')}
                      className="min-h-[44px] flex-row items-center gap-2 rounded-full bg-accent-soft px-4 active:opacity-80"
                      testID="agent-connect-prompt"
                    >
                      <Plug size={15} color={theme.accent} />
                      <Text className="shrink text-[13px] font-semibold text-accent">{t('AssistantConnectTitle')}</Text>
                    </Pressable>
                  ) : null}
                  <AgentPrivacyNotice />
                </View>
              ) : (
                <ScrollView
                  ref={scrollRef}
                  testID="agent-thread"
                  className="flex-1 px-3"
                  // The composer sits right under this list. With 16px at the bottom the
                  // last tool card of a long reply ended up against its border, and any
                  // scroll that landed short left it painted underneath. The extra room
                  // is what keeps the final card readable when the scroll is off by a bit.
                  contentContainerStyle={{ paddingTop: 16, paddingBottom: 28, gap: 10 }}
                  // While a reply streams, the content grows in RAF-batched bursts and each
                  // animated scrollToEnd supersedes the last one mid-flight. When the
                  // streaming bubble (spinner included) is then swapped for the persisted
                  // message the content shrinks and the interrupted animation lands short,
                  // with the last cards cut off. Jump without animation until the reply
                  // settles, then animate the final correction as before.
                  onContentSizeChange={() =>
                    scrollRef.current?.scrollToEnd({ animated: !isSending && !reduceMotion })
                  }
                  // And on resize, not only on new content. The keyboard shortens this
                  // list without changing a word in it, so onContentSizeChange stays
                  // quiet and the message you were reading slides out of view exactly
                  // as you start replying to it.
                  onLayout={() => scrollRef.current?.scrollToEnd({ animated: false })}
                >
                  {messages.map((message, index) =>
                    message.role === 'USER' ? (
                      <View
                        key={`${index}-u`}
                        className="max-w-[88%] self-end rounded-card rounded-br-md bg-accent px-3.5 py-2.5"
                      >
                        <Text className="text-[15px] leading-[22px] text-on-accent">
                          {message.segments[0]?.text}
                        </Text>
                      </View>
                    ) : (
                      <View
                        key={`${index}-a`}
                        className="max-w-[92%] self-start rounded-card rounded-bl-md bg-surface-2 px-3.5 py-2.5"
                      >
                        <AgentSegments segments={message.segments} onInternalLink={goToPage} />
                      </View>
                    ),
                  )}
                  {isSending && (
                    <View
                      accessibilityLabel={t('AgentThinking')}
                      className={`max-w-[92%] self-start rounded-card rounded-bl-md bg-surface-2 ${
                        streamSegments.length > 0 ? 'px-3.5 py-2.5' : 'px-4 py-3'
                      }`}
                    >
                      {streamSegments.length > 0 ? (
                        <>
                          <AgentSegments segments={streamSegments} onInternalLink={goToPage} />
                          {/* Still streaming: keep a small spinner under the growing reply. */}
                          <ActivityIndicator
                            size="small"
                            color={theme.accent}
                            style={{ marginTop: 8, alignSelf: 'flex-start' }}
                          />
                        </>
                      ) : (
                        <ActivityIndicator size="small" color={theme.accent} />
                      )}
                    </View>
                  )}
                  {/* The thread's last node. It gives the list a real end to measure
                      (the gap before it counts as clearance too) and gives tests a
                      handle on where the content stops. */}
                  <View testID="agent-thread-end" />
                </ScrollView>
              )}

              {/* Composer */}
              <View className="flex-row items-end gap-2 border-t border-border p-2.5">
                <TextInput
                  value={input}
                  onChangeText={setInput}
                  placeholder={t('AgentInputPlaceholder')}
                  placeholderTextColor={theme.text3}
                  multiline
                  maxLength={4000}
                  className="max-h-32 flex-1 rounded-card border border-border bg-bg px-4 py-2.5 text-[15px] text-text"
                  testID="agent-input"
                />
                <Pressable
                  accessibilityLabel={t('AgentSend')}
                  onPress={() => send()}
                  disabled={!input.trim() || isSending}
                  className={`h-10 w-10 items-center justify-center rounded-full bg-accent ${
                    !input.trim() || isSending ? 'opacity-40' : 'active:opacity-80'
                  }`}
                  testID="agent-send"
                >
                  <Send size={17} color={theme.onAccent} />
                </Pressable>
              </View>
            </>
          )}
        </View>
      </View>
      {/* Toasts must be hosted INSIDE the modal's native window. See ModalToastHost. */}
      <ModalToastHost />
    </Modal>
  );
}
