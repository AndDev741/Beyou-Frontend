import { useEffect, useRef, useState } from 'react';
import { View, Text, Switch } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  getNotificationPreferences,
  updateNotificationPreferences,
} from '@beyou/api/notification/notificationPreferences';
import { getFriendlyErrorMessage } from '@beyou/api/apiError';
import { notify } from '../../notify';
import AssistantPushSwitch from '../../push/AssistantPushSwitch';
import { useBeyouTheme } from '../../theme/ThemeProvider';

/** The two mail switches this section owns, by the name the server gives each. */
type MailPrefs = { engagementEmail: boolean; secondBrainEmail: boolean };

/**
 * The mail switches, mirroring web's NotificationConfiguration: the engagement mail, and
 * Second Brain's mail (the week's closing on Monday and a question when the person drifts).
 * The second one is the same preference the Second Brain screen shows among its sources, so
 * either place turns it on or off.
 *
 * Loads its own state rather than reading the perfil slice: the preferences do not ride
 * the profile response (they live in their own table, see the backend's V24) and only this
 * screen renders them, so putting them in the slice would mean every login fetching booleans
 * nothing else reads.
 *
 * Optimistic, reverting on failure. A switch that waits for a round trip before moving
 * reads as broken on a phone connection, and the cost of being wrong is one repaint.
 *
 * One save at a time, each sending only its own field (the PUT is partial), and a failure
 * puts back only the switch that failed. See ReminderSection for what two saves in flight did.
 */
export default function NotificationSection() {
  const { theme } = useBeyouTheme();
  const { t } = useTranslation();
  const [prefs, setPrefs] = useState<MailPrefs | null>(null);
  const [saving, setSaving] = useState(false);
  // State lags a render behind; a second change inside the same frame would read `false`.
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const res = await getNotificationPreferences();
      if (!active) return;
      // Silent on failure: nobody opened settings to read these rows, so a toast about a
      // preference they have not touched is noise. The switches stay unavailable.
      if (res.error) { setPrefs(null); return; }
      setPrefs({
        engagementEmail: Boolean(res.data?.engagementEmail),
        // Opt-in, and absent from a server older than the weekly review.
        secondBrainEmail: Boolean(res.data?.secondBrainEmail),
      });
    })();
    return () => { active = false; };
  }, []);

  const save = async (field: keyof MailPrefs, next: boolean) => {
    if (!prefs || inFlight.current) return;
    inFlight.current = true;
    setPrefs((current) => (current ? { ...current, [field]: next } : current));
    setSaving(true);
    // The engagement switch keeps the bare boolean it has always sent.
    const res = await updateNotificationPreferences(field === 'engagementEmail' ? next : { [field]: next });
    inFlight.current = false;
    setSaving(false);
    if (res.error) {
      setPrefs((current) => (current ? { ...current, [field]: !next } : current));
      notify.error(getFriendlyErrorMessage(t, res.error));
    }
  };

  return (
    <View className="gap-2">
      <Text className="text-text-2 text-sm font-semibold">{t('NotificationEmails')}</Text>
      <Text className="text-text-3 text-xs">{t('NotificationEmailsDescription')}</Text>

      <View className="mt-1 flex-row items-center justify-between">
        <Text className="text-text-2 flex-1 pr-3 text-sm">{t('NotificationEmailsToggle')}</Text>
        <Switch
          value={Boolean(prefs?.engagementEmail)}
          onValueChange={(next) => void save('engagementEmail', next)}
          disabled={prefs === null || saving}
          testID="engagement-email-toggle"
          accessibilityLabel={t('NotificationEmailsToggle')}
          trackColor={{ true: theme.accent, false: theme.border }}
        />
      </View>

      <View className="mt-3 gap-2" testID="second-brain-email-section">
        <Text className="text-text-2 text-sm font-semibold">{t('SecondBrainAlertsTitle')}</Text>
        <Text className="text-text-3 text-xs">{t('SecondBrainAlertsDetail')}</Text>

        <View className="mt-1 flex-row items-center justify-between">
          <Text className="text-text-2 flex-1 pr-3 text-sm">{t('SecondBrainAlertsToggle')}</Text>
          <Switch
            value={Boolean(prefs?.secondBrainEmail)}
            onValueChange={(next) => void save('secondBrainEmail', next)}
            disabled={prefs === null || saving}
            testID="second-brain-email-toggle"
            accessibilityLabel={t('SecondBrainAlertsToggle')}
            accessibilityHint={t('SecondBrainAlertsDetail')}
            // The system switch is 31 points tall on iOS; the slop makes it 47 for a finger.
            hitSlop={{ top: 8, bottom: 8 }}
            trackColor={{ true: theme.accent, false: theme.border }}
          />
        </View>
      </View>

      <Text className="text-text-3 text-xs">{t('NotificationEmailsTransactionalNote')}</Text>

      {/* The assistant's notifications on this phone. Nothing is drawn on a build that cannot
          receive them, so the section reads as before there. */}
      <AssistantPushSwitch tone="settings" className="mt-3" testID="assistant-push-settings" />
    </View>
  );
}
