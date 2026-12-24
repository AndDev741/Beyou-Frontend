import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Linking, Pressable, Switch, Text, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { CalendarDays, FileText, Mail, Plug, Sparkles, Wallet } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { getFriendlyErrorMessage } from '@beyou/api/apiError';
import type { ApiErrorPayload } from '@beyou/api/apiError';
import { startGoogleConnection } from '@beyou/api/connections/connectionsApi';
import {
  CONNECTION_LEVELS,
  GOOGLE_SOURCES,
  type AgentPassOutcome,
  type ConnectionLevel,
  type GoogleSource,
} from '@beyou/types/connections/connections';
import { connectionsPrivacyNoticeKey } from '@beyou/state/connections/notionRules';
import { notify } from '../notify';
import AssistantPushSwitch from '../push/AssistantPushSwitch';
import Block from '../secondBrain/Block';
import type { AppDispatch } from '../store';
import { useBeyouTheme } from '../theme/ThemeProvider';
import AiPrivacyNotice from '../ui/agent/AiPrivacyNotice';
import { openAgentPanelAt } from '../ui/agent/agentPanelBus';
import Button from '../ui/Button';
import IconTile from '../ui/IconTile';
import ConnectedAgents from './ConnectedAgents';
import {
  changeProactive,
  changeSourceLevel,
  disconnect,
  ensureConnections,
  ensureInbox,
  refreshConnections,
  refreshInbox,
  runPass,
  selectConnections,
} from './connectionsActions';
import { formatInstant } from './formatWhen';

const SOURCE_ICON: Record<GoogleSource, LucideIcon> = {
  GOOGLE_CALENDAR: CalendarDays,
  GMAIL: Mail,
};

type Levels = Record<GoogleSource, ConnectionLevel>;

/** What is being waited on. One thing at a time: every answer carries the whole state. */
type Busy = 'connect' | 'disconnect' | 'proactive' | 'run' | GoogleSource | null;

/**
 * Off, read, or read and act, as three radios in a row.
 *
 * Its own control and not the shared `SegmentedControl`: that one is sized for a form, where
 * "Read and act" in a third of a phone's width would wrap inside a 24-point segment. These
 * are 40 points tall and centre a label that takes two lines.
 */
function LevelControl({
  label,
  value,
  disabled,
  onChange,
  testID,
}: {
  label: string;
  value: ConnectionLevel;
  disabled: boolean;
  onChange: (level: ConnectionLevel) => void;
  testID: string;
}) {
  const { t } = useTranslation();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      className="flex-row gap-1 rounded-control bg-surface-2 p-1"
      testID={testID}
    >
      {CONNECTION_LEVELS.map((level) => {
        const active = level === value;
        return (
          <Pressable
            key={level}
            accessibilityRole="radio"
            accessibilityLabel={t(`ConnectionsLevel${level}`)}
            accessibilityState={{ selected: active, checked: active, disabled }}
            disabled={disabled}
            onPress={() => onChange(level)}
            className={`min-h-[40px] flex-1 items-center justify-center rounded-[7px] px-2 py-1.5 ${
              active ? 'bg-surface' : ''
            } ${disabled ? 'opacity-60' : ''}`}
            testID={`${testID}-${level}`}
          >
            <Text className={`text-center text-[13px] font-semibold ${active ? 'text-text' : 'text-text-2'}`}>
              {t(`ConnectionsLevel${level}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Only a full web address is handed to the system browser. */
const isWebAddress = (value: unknown): value is string => typeof value === 'string' && /^https?:\/\//i.test(value);

type ConnectedAppsProps = {
  /** On the Second Brain screen: one line saying these are not the switches above. */
  secondBrainNote?: boolean;
  /**
   * Called once the system browser has the Google page. The assistant sheet closes itself
   * here: it is a window of its own, and left open it would cover the screen Google returns to.
   */
  onLeaving?: () => void;
  testID?: string;
};

/**
 * The apps outside Beyou the assistant may use, and how far it may go in each.
 *
 * One block, in the assistant sheet and on the Second Brain screen under the source switches.
 * Both read the same slice, so a level changed in one is the level shown in the other.
 *
 * Google is one sign-in for two sources. Each has a level: off, read, or read and act. Before
 * Google is connected the two controls choose what to ask for. After, a change is saved at
 * once, unless Google has not given permission for that level yet: then the server says so
 * and the person is sent to Google to give it.
 *
 * The connection itself happens in the system browser. Google sends the person to the web app,
 * which hands them back to `beyou://google-connected`, and that screen finishes the job.
 */
export default function ConnectedApps({ secondBrainNote = false, onLeaving, testID = 'connected-apps' }: ConnectedAppsProps) {
  const { t, i18n } = useTranslation();
  const { theme } = useBeyouTheme();
  const dispatch = useDispatch<AppDispatch>();
  const { connections, connectionsError, home } = useSelector(selectConnections);
  const [busy, setBusy] = useState<Busy>(null);
  // State is too late to stop a second tap; the ref is what a handler checks.
  const busyRef = useRef(false);
  const [wanted, setWanted] = useState<Levels>({ GOOGLE_CALENDAR: 'READ', GMAIL: 'READ' });
  /** The level a control is being saved to, shown while the server answers. */
  const [savingLevel, setSavingLevel] = useState<{ source: GoogleSource; level: ConnectionLevel } | null>(null);
  const [savingProactive, setSavingProactive] = useState<boolean | null>(null);
  const [outcome, setOutcome] = useState<AgentPassOutcome | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    dispatch(ensureConnections(t));
    dispatch(ensureInbox(t));
    return () => {
      mounted.current = false;
    };
  }, [dispatch, t]);

  // Back from the browser. The return screen normally brings the new state with it, but a
  // person can also come back on their own, with the connection made or not.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void dispatch(refreshConnections(t));
      void dispatch(refreshInbox(t));
    });
    return () => subscription.remove();
  }, [dispatch, t]);

  const begin = (what: Exclude<Busy, null>): boolean => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(what);
    return true;
  };
  const end = () => {
    busyRef.current = false;
    if (mounted.current) setBusy(null);
  };
  const fail = (error?: ApiErrorPayload) => notify.error(getFriendlyErrorMessage(t, error));

  const google = connections?.google ?? null;
  const proactive = home?.proactive ?? null;

  const levelInEffect = (source: GoogleSource): ConnectionLevel =>
    google?.sources.find((item) => item.source === source)?.level ?? 'OFF';

  /** Sends the person to Google to give, or widen, the permission. */
  const startTrip = async (levels: Levels) => {
    if (!begin('connect')) return;
    const response = await startGoogleConnection(
      { calendar: levels.GOOGLE_CALENDAR, gmail: levels.GMAIL, client: 'MOBILE' },
      t,
    );
    if (!response.success) {
      end();
      fail(response.error);
      return;
    }
    const { authUrl } = response.success;
    // A server without a real Google client (a test one) answers with a path of its own.
    // There is nothing for the system browser in that.
    if (!isWebAddress(authUrl)) {
      end();
      notify.error(t('CONNECTION_UNAVAILABLE'));
      return;
    }
    try {
      await Linking.openURL(authUrl);
      onLeaving?.();
    } catch {
      notify.error(t('CONNECTION_UNAVAILABLE'));
    }
    end();
  };

  const changeLevel = async (source: GoogleSource, level: ConnectionLevel) => {
    if (!google) return;
    if (!google.connected) {
      setWanted((current) => ({ ...current, [source]: level }));
      return;
    }
    if (level === levelInEffect(source) || !begin(source)) return;
    setSavingLevel({ source, level });
    const response = await dispatch(changeSourceLevel(source, level, t));
    if (mounted.current) setSavingLevel(null);
    end();
    if (response.success) {
      notify.success(t('ConnectionsLevelSaved'));
      // What the assistant may read decides whether its own pass is available.
      void dispatch(refreshInbox(t));
      return;
    }
    if (response.error?.errorKey === 'CONNECTION_CONSENT_NEEDED') {
      notify.info(t('ConnectionsConsentNeeded'));
      await startTrip({
        GOOGLE_CALENDAR: levelInEffect('GOOGLE_CALENDAR'),
        GMAIL: levelInEffect('GMAIL'),
        [source]: level,
      });
      return;
    }
    fail(response.error);
  };

  const reconnect = () => {
    const levels: Levels = { GOOGLE_CALENDAR: levelInEffect('GOOGLE_CALENDAR'), GMAIL: levelInEffect('GMAIL') };
    const anything = GOOGLE_SOURCES.some((source) => levels[source] !== 'OFF');
    void startTrip(anything ? levels : { GOOGLE_CALENDAR: 'READ', GMAIL: 'READ' });
  };

  const disconnectNow = async () => {
    if (!begin('disconnect')) return;
    const response = await dispatch(disconnect(t));
    end();
    if (!response.success) {
      fail(response.error);
      return;
    }
    if (mounted.current) setOutcome(null);
    notify.success(t('ConnectionsDisconnected'));
    void dispatch(refreshInbox(t));
  };

  const confirmDisconnect = () => {
    Alert.alert(t('ConnectionsDisconnectConfirmTitle'), t('ConnectionsDisconnectConfirmBody'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('ConnectionsDisconnectConfirm'), style: 'destructive', onPress: () => void disconnectNow() },
    ]);
  };

  const toggleProactive = async (enabled: boolean) => {
    if (!begin('proactive')) return;
    setSavingProactive(enabled);
    const response = await dispatch(changeProactive(enabled, t));
    if (mounted.current) setSavingProactive(null);
    end();
    if (!response.success) fail(response.error);
  };

  const runNow = async () => {
    if (!begin('run')) return;
    setOutcome(null);
    const response = await dispatch(runPass(t));
    end();
    if (!response.success) {
      fail(response.error);
      return;
    }
    if (mounted.current) setOutcome(response.success.outcome);
  };

  const nothingWanted = GOOGLE_SOURCES.every((source) => wanted[source] === 'OFF');
  // Nothing can be connected here, and nothing is: the levels would be controls for nothing.
  const unavailable = !!connections && !connections.available && !google?.connected;
  // Null for every account that is not shown beFree, which is nearly all of them.
  const befree = connections?.befree ?? null;
  // The same for Notion.
  const notion = connections?.notion ?? null;

  return (
    <Block title={t('ConnectionsTitle')} hint={t('ConnectionsIntro')} testID={testID}>
      {secondBrainNote ? (
        <Text className="mb-4 text-[12.5px] leading-[18px] text-text-3">{t('ConnectionsSecondBrainNote')}</Text>
      ) : null}

      {!connections && !connectionsError ? (
        <View className="items-start py-2" testID="connections-loading">
          <ActivityIndicator color={theme.accent} />
        </View>
      ) : null}

      {!connections && connectionsError ? (
        <View className="items-start gap-2" testID="connections-error">
          <Text className="text-sm text-text-2">{t('ConnectionsLoadFailed')}</Text>
          <Button
            text={t('TryAgain')}
            mode="tonal"
            size="auto"
            onPress={() => void dispatch(refreshConnections(t))}
            testID="connections-retry"
          />
        </View>
      ) : null}

      {connections && google ? (
        <View className="gap-4">
          <View className="flex-row items-center gap-3">
            <IconTile size={34}>
              <Plug size={17} color={theme.accent} />
            </IconTile>
            <View className="min-w-0 flex-1">
              <Text className="text-sm font-semibold text-text">{t('ConnectionsGoogle')}</Text>
              <Text className="mt-0.5 text-[13px] leading-[18px] text-text-2" testID="connections-account">
                {google.connected && google.account
                  ? t('ConnectionsConnectedAs', { account: google.account })
                  : google.connected
                    ? t('ConnectionsGoogleDetail')
                    : t('ConnectionsNotConnected')}
              </Text>
            </View>
          </View>

          {unavailable ? (
            <Text className="text-[13px] leading-[18px] text-text-2" testID="connections-unavailable">
              {t('ConnectionsUnavailable')}
            </Text>
          ) : (
            <>
              {!google.connected ? (
                <Text className="text-[13px] leading-[18px] text-text-2">{t('ConnectionsGoogleDetail')}</Text>
              ) : null}

              {google.needsReconnect ? (
                <View className="items-start gap-2" testID="connections-reconnect-note">
                  <Text accessibilityRole="alert" className="text-[13px] leading-[18px] text-danger">
                    {t('ConnectionsNeedsReconnect')}
                  </Text>
                  {connections.available ? (
                    <Button
                      text={t('ConnectionsReconnect')}
                      mode="tonal"
                      size="auto"
                      submitting={busy === 'connect'}
                      disabled={busy !== null}
                      onPress={reconnect}
                      testID="connections-reconnect"
                    />
                  ) : null}
                </View>
              ) : null}

              {GOOGLE_SOURCES.map((source) => {
                const Icon = SOURCE_ICON[source];
                const name = t(`ConnectionsSource${source}`);
                const level =
                  savingLevel?.source === source
                    ? savingLevel.level
                    : google.connected
                      ? levelInEffect(source)
                      : wanted[source];
                return (
                  <View key={source} className="gap-2" testID={`connections-source-${source}`}>
                    <View className="flex-row items-center gap-2">
                      <Icon size={16} color={level === 'OFF' ? theme.text3 : theme.accent} />
                      <Text className="text-sm font-semibold text-text">{name}</Text>
                    </View>
                    <LevelControl
                      label={t('ConnectionsLevelFor', { source: name })}
                      value={level}
                      disabled={busy !== null}
                      onChange={(next) => void changeLevel(source, next)}
                      testID={`connections-level-${source}`}
                    />
                    <Text className="text-[13px] leading-[18px] text-text-2" testID={`connections-detail-${source}`}>
                      {t(`ConnectionsDetail${source}_${level}`)}
                    </Text>
                  </View>
                );
              })}

              {!google.connected ? (
                <View className="items-start gap-2">
                  {nothingWanted ? (
                    <Text className="text-[13px] leading-[18px] text-text-2">{t('ConnectionsPickOne')}</Text>
                  ) : null}
                  <Button
                    text={t('ConnectionsConnect')}
                    mode="primary"
                    size="auto"
                    submitting={busy === 'connect'}
                    disabled={busy !== null || nothingWanted}
                    onPress={() => void startTrip(wanted)}
                    testID="connections-connect"
                  />
                  {busy === 'connect' ? (
                    <Text accessibilityLiveRegion="polite" className="text-[12.5px] text-text-3">
                      {t('ConnectionsConnecting')}
                    </Text>
                  ) : null}
                  <Text className="text-[12.5px] leading-[18px] text-text-3">{t('ConnectionsGoogleWarning')}</Text>
                </View>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy !== null}
                  onPress={confirmDisconnect}
                  // A line of text 44 points tall: a quiet control that still takes a finger.
                  className={`min-h-[44px] justify-center self-start active:opacity-70 ${busy !== null ? 'opacity-60' : ''}`}
                  testID="connections-disconnect"
                >
                  <Text className="text-[13px] font-semibold text-danger">{t('ConnectionsDisconnect')}</Text>
                </Pressable>
              )}
            </>
          )}

          {/* beFree, for the accounts the server shows it to. It is connected on the web, where
              its consent screen returns to, so the phone says how things stand and where to
              change them. The assistant uses it here all the same. */}
          {befree ? (
            <View className="gap-2 border-t border-border pt-4" testID="befree-app">
              <View className="flex-row items-center gap-3">
                <IconTile size={34}>
                  <Wallet size={17} color={theme.accent} />
                </IconTile>
                <View className="min-w-0 flex-1">
                  <Text className="text-sm font-semibold text-text">{t('BefreeName')}</Text>
                  <Text className="mt-0.5 text-[13px] leading-[18px] text-text-2" testID="befree-status">
                    {befree.connected ? t(`ConnectionsDetailBEFREE_${befree.level}`) : t('BefreeDetail')}
                  </Text>
                </View>
              </View>
              <Text className="text-[12.5px] leading-[18px] text-text-3" testID="befree-on-web">
                {t(befree.connected && befree.needsReconnect ? 'BefreeNeedsReconnectOnWeb' : 'BefreeOnWeb')}
              </Text>
            </View>
          ) : null}

          {/* Notion, the same way: connected on the web, used here. */}
          {notion ? (
            <View className="gap-2 border-t border-border pt-4" testID="notion-app">
              <View className="flex-row items-center gap-3">
                <IconTile size={34}>
                  <FileText size={17} color={theme.accent} />
                </IconTile>
                <View className="min-w-0 flex-1">
                  <Text className="text-sm font-semibold text-text">{t('NotionName')}</Text>
                  <Text className="mt-0.5 text-[13px] leading-[18px] text-text-2" testID="notion-status">
                    {notion.connected ? t(`ConnectionsDetailNOTION_${notion.level}`) : t('NotionDetail')}
                  </Text>
                  {notion.connected && notion.workspace ? (
                    <Text className="mt-0.5 text-[12.5px] leading-[18px] text-text-3" testID="notion-workspace">
                      {t('NotionConnectedTo', { workspace: notion.workspace })}
                    </Text>
                  ) : null}
                </View>
              </View>
              <Text className="text-[12.5px] leading-[18px] text-text-3" testID="notion-on-web">
                {t(notion.connected && notion.needsReconnect ? 'NotionNeedsReconnectOnWeb' : 'NotionOnWeb')}
              </Text>
            </View>
          ) : null}

          <ConnectedAgents />

          {!unavailable || befree?.connected || notion?.connected ? (
            <AiPrivacyNotice
              messageKey={connectionsPrivacyNoticeKey(Boolean(befree?.connected), Boolean(notion?.connected))}
              testID="connections-privacy-notice"
              className="border-t border-border pt-4"
            />
          ) : null}

          {proactive && !unavailable ? (
            <View className="gap-3 border-t border-border pt-4" testID="proactive">
              <View className="flex-row items-start gap-3">
                <View className="pt-0.5">
                  <Sparkles size={18} color={proactive.enabled ? theme.accent : theme.text3} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-sm font-semibold text-text">{t('ProactiveTitle')}</Text>
                  <Text className="mt-0.5 text-[13px] leading-[18px] text-text-2" testID="proactive-detail">
                    {t(proactive.available ? 'ProactiveDetail' : 'ProactiveUnavailable')}
                  </Text>
                </View>
                <Switch
                  value={savingProactive ?? proactive.enabled}
                  onValueChange={(next) => void toggleProactive(next)}
                  // Off is always allowed: a pass left on must not be stuck on because Google
                  // went away.
                  disabled={busy !== null || (!proactive.available && !proactive.enabled)}
                  accessibilityLabel={t('ProactiveTitle')}
                  accessibilityHint={t(proactive.available ? 'ProactiveDetail' : 'ProactiveUnavailable')}
                  hitSlop={{ top: 8, bottom: 8 }}
                  trackColor={{ true: theme.accent, false: theme.border }}
                  testID="proactive-switch"
                />
              </View>

              {proactive.enabled && proactive.available ? (
                <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1.5">
                  <Button
                    text={t('ProactiveRunNow')}
                    mode="tonal"
                    size="auto"
                    className="px-4"
                    submitting={busy === 'run'}
                    disabled={busy !== null}
                    onPress={() => void runNow()}
                    testID="proactive-run"
                  />
                  <Text className="text-[12.5px] text-text-3" testID="proactive-last-run">
                    {proactive.lastRunAt
                      ? t('ProactiveLastRun', { when: formatInstant(proactive.lastRunAt, i18n.language) })
                      : t('ProactiveNeverRan')}
                  </Text>
                </View>
              ) : null}

              {busy === 'run' ? (
                <Text accessibilityLiveRegion="polite" className="text-[13px] leading-[18px] text-text-2" testID="proactive-running">
                  {t('ProactiveRunning')}
                </Text>
              ) : null}

              {outcome && busy !== 'run' ? (
                <Text accessibilityLiveRegion="polite" className="text-[13px] leading-[18px] text-text-2" testID="proactive-outcome">
                  {t(`ProactiveOutcome${outcome}`)}
                </Text>
              ) : null}

              {proactive.updatesChatId ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => openAgentPanelAt({ chatId: proactive.updatesChatId as string })}
                  className="min-h-[44px] justify-center self-start active:opacity-70"
                  testID="proactive-open-updates"
                >
                  <Text className="text-[13px] font-semibold text-accent">{t('ProactiveOpenUpdates')}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {/* Only once something is connected: before that nothing can notify. The switch
              itself draws nothing on a build or against a server without notifications. */}
          {google?.connected || befree?.connected || notion?.connected ? (
            <AssistantPushSwitch className="border-t border-border pt-4" testID="assistant-push" />
          ) : null}
        </View>
      ) : null}
    </Block>
  );
}
