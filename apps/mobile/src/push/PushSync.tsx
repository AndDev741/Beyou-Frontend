import { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import type { RootState } from '../store';
import { isPushBuilt } from './pushBuild';
import { renewAssistantPush, syncAssistantPush } from './assistantPush';
import { onDeviceTokenChange, onPushTap, showAssistantPushInForeground, takeLaunchTap, type PushTap } from './pushDevice';
import { routePushTap } from './pushTap';

/**
 * Keeps the assistant's notifications true for whoever is signed in. Renders nothing.
 *
 * Mounted in the root layout beside the other `*Sync` components. On a build without push it
 * does nothing at all, which is every build until Firebase's file is added.
 *
 * A tap is only followed for a signed-in account. One that arrives earlier (the tap that
 * started the app, before the session is back) is kept and followed once the account is known.
 * The sheet's own bus parks the request for a minute, which covers the dashboard mounting.
 */
export default function PushSync() {
  const { t, i18n } = useTranslation();
  const status = useSelector((s: RootState) => s.auth.status);
  const signedIn = status === 'authenticated';
  const signedInRef = useRef(signedIn);
  signedInRef.current = signedIn;
  const waiting = useRef<PushTap | null>(null);
  // The listener and the launch read can both see the tap that started the app.
  const followed = useRef<string | null>(null);

  useEffect(() => {
    if (!isPushBuilt()) return;
    showAssistantPushInForeground();

    const follow = (tap: PushTap) => {
      if (tap.id && followed.current === tap.id) return;
      if (!signedInRef.current) {
        waiting.current = tap;
        return;
      }
      if (routePushTap(tap) && tap.id) followed.current = tap.id;
    };

    const launch = takeLaunchTap();
    if (launch) follow(launch);
    const stopTaps = onPushTap(follow);
    const stopTokens = onDeviceTokenChange((token) => {
      if (signedInRef.current) void renewAssistantPush(token);
    });
    return () => {
      stopTaps();
      stopTokens();
    };
  }, []);

  // The channel's name is the one string Android shows for it, so it follows the language.
  const channelName = t('PushChannelName');
  useEffect(() => {
    if (!isPushBuilt() || !signedIn) return;
    void syncAssistantPush(channelName);
    const tap = waiting.current;
    waiting.current = null;
    if (tap && routePushTap(tap) && tap.id) followed.current = tap.id;
    // i18n.language: a language picked in settings renames the channel on the spot.
  }, [signedIn, channelName, i18n.language]);

  return null;
}
