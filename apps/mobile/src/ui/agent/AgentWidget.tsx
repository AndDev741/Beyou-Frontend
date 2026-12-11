import { useContext, useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { Sparkles } from 'lucide-react-native';
import type { AppDispatch, RootState } from '../../store';
import { useBeyouTheme } from '../../theme/ThemeProvider';
import { ensureConnections, refreshInbox } from '../../connections/connectionsActions';
import AgentChatModal, { type AgentPane } from './AgentChatModal';
import { hasAgentPanelTarget, onAgentPanelOpen, takeAgentPanelTarget } from './agentPanelBus';
import { useAgentChat } from './useAgentChat';

interface AgentWidgetProps {
  /**
   * Draws the floating bubble. A host that already offers its own trigger — the
   * centre button of `BottomNav`, which is every signed-in screen on mobile —
   * passes `false` and lets the bar be the way in; the conversation still lives
   * here. Defaults to `true` for anyone mounting the widget on its own, with no
   * bar (the same cut as the web, where the bubble only appears from `lg`, the
   * width at which the bottom bar does not exist).
   */
  showFab?: boolean;
}

/**
 * Global AI assistant entry point, mounted once in the (app) layout so it
 * floats over every authenticated screen. Chat state lives here (via
 * useAgentChat), so closing the modal or navigating never loses the thread.
 */
export default function AgentWidget({ showFab = true }: AgentWidgetProps) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  const insets = useContext(SafeAreaInsetsContext);
  const isTutorialCompleted = useSelector(
    (state: RootState) => state.perfil.isTutorialCompleted
  );
  const dispatch = useDispatch<AppDispatch>();
  const [open, setOpen] = useState(false);
  const [paneRequest, setPaneRequest] = useState<{ pane: AgentPane; seq: number }>({ pane: 'thread', seq: 0 });
  const chat = useAgentChat();

  const openPanel = () => {
    // Whoever asked may have said where: the queue, the connected apps, or one conversation
    // (the assistant's notes). With nothing said it is the conversation, as it always was.
    const target = takeAgentPanelTarget();
    setPaneRequest((current) => ({ pane: target?.pane ?? 'thread', seq: current.seq + 1 }));
    if (target?.chatId) chat.openChatFromOutside(target.chatId);
    else chat.ensureLoaded();
    // The sheet shows what waits for the person and whether Google is connected. Both are read
    // here and not by the sheet, so the sheet stays something a test can render with no network.
    // The queue is read on every open: it moves while the app is closed, and nothing pushes it.
    void dispatch(refreshInbox(t));
    dispatch(ensureConnections(t));
    setOpen(true);
  };

  // The bottom bar's centre button is the phone trigger; it asks for the panel
  // through an event because the open state lives here. The subscription obeys
  // the same gate as the bubble: during onboarding nothing opens.
  // Deps are the gate alone: `openPanel` is recreated every render, and
  // resubscribing every render would change nothing — the closure only uses
  // the state setters, `dispatch`, `t` and the chat's `ensureLoaded` /
  // `openChatFromOutside`. Those only change with the language, and one kept
  // from before a switch does the same work and words an error in the old one.
  useEffect(() => {
    if (!isTutorialCompleted) return;
    // A request made before this subscribed: the screen Google returns to can ask while the
    // app is still starting. The bus drops one that has waited too long.
    if (hasAgentPanelTarget()) openPanel();
    return onAgentPanelOpen(openPanel);
  }, [isTutorialCompleted]);

  // Hidden until onboarding finishes: the tutorial (manual or AI) should own
  // the user's attention, and the AI wizard already covers assisted setup.
  if (!isTutorialCompleted) {
    return null;
  }

  return (
    <>
      {showFab && !open ? (
        <Pressable
          accessibilityLabel={t('OpenAssistant')}
          accessibilityRole="button"
          onPress={openPanel}
          testID="agent-fab"
          className="absolute right-5 h-14 w-14 items-center justify-center rounded-full bg-accent active:scale-95"
          style={{
            // High enough to clear the dashboard's bottom shortcuts row.
            bottom: (insets?.bottom ?? 0) + 70,
            elevation: 6,
            shadowColor: '#000',
            shadowOpacity: 0.25,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 4 },
          }}
        >
          <Sparkles size={24} color={theme.onAccent} />
        </Pressable>
      ) : null}

      <AgentChatModal visible={open} onClose={() => setOpen(false)} chat={chat} paneRequest={paneRequest} />
    </>
  );
}
