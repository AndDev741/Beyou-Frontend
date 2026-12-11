import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import type { Approval } from '@beyou/types/connections/connections';
import type { AppDispatch } from '../store';
import Button from '../ui/Button';
import ApprovalCard from './ApprovalCard';
import { refreshInbox, useInbox } from './connectionsActions';

type ApprovalsTrayProps = {
  onInternalLink?: (href: string) => void;
  /**
   * The full view, for the assistant's own pane: it says so when nothing waits, reports a
   * queue that did not load, and lists what was decided lately. Without it the tray is the
   * compact one for the dashboard, which draws nothing at all when nothing waits.
   */
  full?: boolean;
  /** A rule above the tray, for when it sits under something else in a card. Only drawn with the tray. */
  divided?: boolean;
  testID?: string;
};

/**
 * "Waiting for you (n)": what the assistant wants to do and has not been told it may.
 *
 * A card answered here stays where it was until the tray goes away, now saying how it ended.
 * The person who tapped Approve has to see "Done" and the link to the event on the card they
 * tapped, and a list that closed up under their thumb would put the next card's Approve
 * where this one's was.
 */
export default function ApprovalsTray({
  onInternalLink,
  full = false,
  divided = false,
  testID = 'approvals-tray',
}: ApprovalsTrayProps) {
  const { t } = useTranslation();
  const dispatch = useDispatch<AppDispatch>();
  const { approvals, inboxFailed } = useInbox();
  // Every id that has been in the waiting list while this tray was up, in the order it came.
  const seenWaiting = useRef<string[]>([]);
  const [retrying, setRetrying] = useState(false);

  if (!approvals) {
    if (!full || !inboxFailed) return null;
    return (
      <View className="items-start gap-2" testID={testID}>
        <Text className="text-sm text-text-2">{t('ApprovalsLoadFailed')}</Text>
        <Button
          text={t('TryAgain')}
          mode="tonal"
          size="auto"
          submitting={retrying}
          onPress={async () => {
            setRetrying(true);
            await dispatch(refreshInbox(t));
            setRetrying(false);
          }}
          testID="approvals-retry"
        />
      </View>
    );
  }

  for (const approval of approvals.pending) {
    if (!seenWaiting.current.includes(approval.id)) seenWaiting.current.push(approval.id);
  }
  const byId = new Map<string, Approval>();
  for (const approval of approvals.recent) byId.set(approval.id, approval);
  for (const approval of approvals.pending) byId.set(approval.id, approval);
  // Waiting ones, and the ones answered from this tray in the place they held.
  const shown = seenWaiting.current.map((id) => byId.get(id)).filter((approval): approval is Approval => !!approval);
  const shownIds = new Set(shown.map((approval) => approval.id));
  const earlier = full ? approvals.recent.filter((approval) => !shownIds.has(approval.id)) : [];
  const waiting = approvals.pending.length;

  if (!full && shown.length === 0) return null;

  return (
    <View className={`gap-2.5 ${divided ? 'border-t border-border pt-3' : ''}`} testID={testID}>
      <Text accessibilityRole="header" className="text-[13px] font-semibold text-text" testID="approvals-title">
        {waiting > 0 ? t('ApprovalsTitleCount', { count: waiting }) : t('ApprovalsTitle')}
      </Text>
      {shown.length === 0 ? (
        <Text className="text-sm text-text-2" testID="approvals-empty">
          {t('ApprovalsEmpty')}
        </Text>
      ) : null}
      {shown.map((approval) => (
        <ApprovalCard key={approval.id} approval={approval} onInternalLink={onInternalLink} />
      ))}
      {earlier.length > 0 ? (
        <View className="mt-2 gap-2.5" testID="approvals-recent">
          <Text accessibilityRole="header" className="text-[13px] font-semibold text-text-2">
            {t('ApprovalsRecent')}
          </Text>
          {earlier.map((approval) => (
            <ApprovalCard key={approval.id} approval={approval} onInternalLink={onInternalLink} />
          ))}
        </View>
      ) : null}
    </View>
  );
}
