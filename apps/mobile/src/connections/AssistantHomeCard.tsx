import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Sparkles } from 'lucide-react-native';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import type { AppDispatch, RootState } from '../store';
import { useBeyouTheme } from '../theme/ThemeProvider';
import { openAgentPanel, openAgentPanelAt } from '../ui/agent/agentPanelBus';
import Card from '../ui/Card';
import IconTile from '../ui/IconTile';
import ApprovalsTray from './ApprovalsTray';
import { hasUnreadNote, refreshInbox, useInbox } from './connectionsActions';

/**
 * The assistant on the dashboard: the way in, a note it left while the person was away, and
 * what it is waiting for a yes or a no on.
 *
 * The dashboard is still the first screen after sign-in on the phone, so this is where those
 * three have to be. The chat lives in a sheet over every screen, and a sheet shows nothing
 * until it is opened: a proposal queued overnight would sit unseen behind the bar's centre
 * button. With nothing waiting the card is one row.
 *
 * It stays out during onboarding, like the bar's assistant button and for the same reason:
 * the tutorial owns the screen, and the sheet this opens does not exist yet.
 */
export default function AssistantHomeCard() {
  const ready = useSelector((state: RootState) => state.perfil.isTutorialCompleted);
  // The part that reads the queue is its own component, so nothing is asked of the server
  // for an account that cannot use the answer yet.
  return ready ? <AssistantHome /> : null;
}

function AssistantHome() {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const inbox = useInbox();

  // No push: the phone learns about a new note or proposal by asking. Coming back to the
  // dashboard, the app returning from the background and the day turning over all ask again.
  const refresh = useCallback(() => dispatch(refreshInbox(t)), [dispatch, t]);
  useAutoRefresh(refresh);

  // The tray keeps a card the person answered in its place, saying how it ended. That is for
  // the moment after the tap, and the dashboard never unmounts, so each time the person leaves
  // this screen the tray starts over with what is still waiting.
  const [visit, setVisit] = useState(0);
  useFocusEffect(useCallback(() => () => setVisit((count) => count + 1), []));

  const updatesChatId = inbox.home?.proactive.updatesChatId ?? null;
  const unread = hasUnreadNote(inbox) && updatesChatId !== null;

  return (
    <Card padded={false} className="gap-3 px-4 py-3" testID="assistant-home">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('OpenAssistant')}
        onPress={openAgentPanel}
        className="min-h-[44px] flex-row items-center gap-3 active:opacity-70"
        testID="assistant-home-open"
      >
        <IconTile size={36}>
          <Sparkles size={17} color={theme.accent} />
        </IconTile>
        <View className="min-w-0 flex-1">
          <Text className="text-[15px] font-semibold text-text">{t('NavAssistant')}</Text>
          <Text numberOfLines={1} className="mt-0.5 text-[13px] text-text-2">
            {t('AssistantEmptyTitle')}
          </Text>
        </View>
        <ChevronRight size={18} color={theme.text3} />
      </Pressable>

      {unread ? (
        <View className="flex-row items-center gap-2 border-t border-border pt-3" testID="assistant-home-note">
          <Text className="min-w-0 flex-1 text-[13px] leading-[18px] text-text">{t('ProactiveUnreadBanner')}</Text>
          <Pressable
            accessibilityRole="button"
            // Opens the sheet on the conversation the notes land in. Showing that conversation
            // is what marks the note as read (see AgentChatModal).
            onPress={() => openAgentPanelAt({ chatId: updatesChatId as string })}
            className="min-h-[44px] justify-center rounded-control px-2 active:bg-surface-2"
            testID="assistant-home-note-open"
          >
            <Text className="text-[13px] font-semibold text-accent">{t('ProactiveUnreadOpen')}</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Draws nothing with nothing waiting. */}
      <ApprovalsTray
        key={visit}
        divided
        onInternalLink={(href) => router.push(href as never)}
        testID="assistant-home-approvals"
      />
    </Card>
  );
}
