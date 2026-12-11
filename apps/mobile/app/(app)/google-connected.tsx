import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { getFriendlyErrorMessage } from '@beyou/api/apiError';
import type { ApiErrorPayload } from '@beyou/api/apiError';
import { refreshInbox } from '../../src/connections/connectionsActions';
import { connectedNoticeSet } from '../../src/connections/connectionsSlice';
import { finishOnce } from '../../src/connections/googleReturn';
import { notify } from '../../src/notify';
import type { AppDispatch, RootState } from '../../src/store';
import { useBeyouTheme } from '../../src/theme/ThemeProvider';
import { openAgentPanelAt } from '../../src/ui/agent/agentPanelBus';
import Button from '../../src/ui/Button';
import { useScreenTopPadding } from '../../src/ui/useScreenTopPadding';

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/**
 * Where Google's consent trip ends on the phone: `beyou://google-connected?code=…&state=…`.
 *
 * Google cannot return to an app, so it returns to the web app, and the web page hands the
 * person here with what Google gave it. This screen passes that to the server, once, and then
 * gets out of the way: back to wherever the person was, with the assistant open and saying
 * Google is connected.
 *
 * Three ways it does not connect, each with a way out. The person said no at Google
 * (`?error=…`). The link arrived without its code. Or the server refused: the ticket expired,
 * it began on another account, Google would not finish.
 *
 * Signed out, it does nothing. The root layout sends anyone without a session to sign-in, and
 * a ticket belongs to the account that started the trip, so there is no finishing it later.
 */
export default function GoogleConnectedScreen() {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  const router = useRouter();
  const topPadding = useScreenTopPadding();
  const dispatch = useDispatch<AppDispatch>();
  const params = useLocalSearchParams<{ code?: string | string[]; state?: string | string[]; error?: string | string[] }>();
  const code = first(params.code);
  const state = first(params.state);
  const refused = first(params.error);

  const authStatus = useSelector((s: RootState) => s.auth.status);
  // The assistant opens for nobody while onboarding runs, so the way back to it waits too.
  const assistantReady = useSelector((s: RootState) => s.perfil.isTutorialCompleted);

  const [phase, setPhase] = useState<'working' | 'denied' | 'failed'>(refused ? 'denied' : 'working');
  const [error, setError] = useState<ApiErrorPayload | null>(null);
  // One run per screen. A ref survives the second pass React 19 makes over effects in strict
  // mode; the same link opened twice is a second screen, which `finishOnce` covers.
  const started = useRef(false);
  const toldSignedOut = useRef(false);
  const mounted = useRef(true);

  const leave = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  const finish = useCallback(
    async (theCode: string, theState: string) => {
      setPhase('working');
      const response = await dispatch(finishOnce(theCode, theState, t));
      if (!mounted.current) return;
      if (!response.success) {
        setError(response.error ?? {});
        setPhase('failed');
        return;
      }
      // What the assistant may read decides whether its own pass is available.
      void dispatch(refreshInbox(t));
      dispatch(connectedNoticeSet(true));
      notify.success(t('GoogleReturnConnected'));
      // Parked for whoever holds the sheet. On a cold start that is a moment away.
      openAgentPanelAt({});
      leave();
    },
    [dispatch, t, leave],
  );

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (authStatus === 'unauthenticated' && !toldSignedOut.current) {
      toldSignedOut.current = true;
      notify.info(t('GoogleReturnSignedOut'));
    }
    if (authStatus !== 'authenticated' || started.current) return;
    started.current = true;
    if (refused) return;
    if (!code || !state) {
      setError({ errorKey: 'CONNECTION_OAUTH_FAILED' });
      setPhase('failed');
      return;
    }
    void finish(code, state);
  }, [authStatus, refused, code, state, finish, t]);

  const openConnectedApps = () => {
    openAgentPanelAt({ pane: 'apps' });
    leave();
  };

  // The server never judged this one (no key): the same ticket can be sent again.
  const canRetry = phase === 'failed' && !!code && !!state && !error?.errorKey;

  return (
    <View
      className="flex-1 items-center justify-center gap-4 bg-bg px-6"
      style={{ paddingTop: topPadding }}
      testID="google-connected-screen"
    >
      {phase === 'working' ? (
        <>
          <ActivityIndicator color={theme.accent} />
          {authStatus === 'authenticated' ? (
            <Text accessibilityLiveRegion="polite" className="text-center text-[15px] text-text-2" testID="google-connected-working">
              {t('GoogleReturnConnecting')}
            </Text>
          ) : null}
        </>
      ) : (
        <>
          <Text accessibilityRole="header" className="text-center text-xl font-semibold text-text">
            {t('GoogleReturnFailed')}
          </Text>
          <Text
            accessibilityRole="alert"
            className="max-w-[340px] text-center text-[15px] leading-[22px] text-text-2"
            testID={phase === 'denied' ? 'google-connected-denied' : 'google-connected-error'}
          >
            {phase === 'denied' ? t('GoogleReturnDenied') : getFriendlyErrorMessage(t, error ?? undefined)}
          </Text>
          <View className="mt-2 items-center gap-2">
            {canRetry ? (
              <Button
                text={t('TryAgain')}
                mode="primary"
                size="medium"
                onPress={() => void finish(code as string, state as string)}
                testID="google-connected-retry"
              />
            ) : null}
            {assistantReady ? (
              <Button
                text={t('ConnectionsOpen')}
                mode={canRetry ? 'tonal' : 'primary'}
                size="medium"
                onPress={openConnectedApps}
                testID="google-connected-apps"
              />
            ) : null}
            <Button
              text={t('GoogleReturnMobileBack')}
              mode="ghost"
              size="medium"
              onPress={leave}
              testID="google-connected-back"
            />
          </View>
        </>
      )}
    </View>
  );
}
