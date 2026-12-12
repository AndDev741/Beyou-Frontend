import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { CalendarClock, CalendarPlus, ChevronDown, ChevronRight, ChevronUp, ExternalLink, FileText, Mail, Wallet } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { getFriendlyErrorMessage } from '@beyou/api/apiError';
import type { Approval, ApprovalKind } from '@beyou/types/connections/connections';
import { approvalErrorKey, befreeArgumentLines } from '@beyou/state/connections/befreeRules';
import { notionArgumentLines } from '@beyou/state/connections/notionRules';
import { notify } from '../notify';
import type { AppDispatch } from '../store';
import { useBeyouTheme } from '../theme/ThemeProvider';
import Button from '../ui/Button';
import IconTile from '../ui/IconTile';
import { decideApproval, findApproval, lookForApproval, useInbox } from './connectionsActions';
import { formatDay, formatInstant } from './formatWhen';

const KIND_ICON: Record<ApprovalKind, LucideIcon> = {
  GOOGLE_CALENDAR_EVENT: CalendarPlus,
  GMAIL_SEND: Mail,
  CALENDAR_TASK: CalendarClock,
  BEFREE_ACTION: Wallet,
  NOTION_ACTION: FileText,
};

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Text className="text-[13px] leading-[18px] text-text">
      <Text className="font-semibold text-text-3">{label}: </Text>
      {children}
    </Text>
  );
}

/** The hours of an event, or "all day" when it has none. */
function eventHours(start: string | null, end: string | null, allDay: string): string {
  if (!start) return allDay;
  return end ? `${start}–${end}` : start;
}

/**
 * What the approval would do, worded for a person.
 *
 * Two layers, because the card also sits on the dashboard and in a chat bubble. What nobody
 * should say yes without is always on show: when an event or a task is, who an email goes to
 * and under which subject. The rest opens on a tap: the place and the note, and the whole text
 * of an email, which is never one tap away from being sent unread.
 */
function Detail({ approval, open }: { approval: Approval; open: boolean }) {
  const { t, i18n } = useTranslation();

  if (approval.kind === 'GMAIL_SEND') {
    const { to, subject, body, replyToMessageId } = approval.detail;
    return (
      <View className="gap-1">
        <Line label={t('ApprovalTo')}>{(to ?? []).join(', ')}</Line>
        <Line label={t('ApprovalSubject')}>{subject}</Line>
        {open ? (
          <View className="gap-1.5" testID="approval-details">
            {replyToMessageId ? <Text className="text-[12.5px] text-text-3">{t('ApprovalIsReply')}</Text> : null}
            <View className="rounded-control border border-border bg-bg px-3 py-2">
              <Text className="text-[13px] leading-[19px] text-text" testID="approval-body">
                {body}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    );
  }

  if (approval.kind === 'GOOGLE_CALENDAR_EVENT') {
    const { date, start, end, location, description } = approval.detail;
    return (
      <View className="gap-1">
        <Line label={t('ApprovalWhen')}>
          {formatDay(date, i18n.language)} · {eventHours(start, end, t('ApprovalAllDay'))}
        </Line>
        {open ? (
          <View className="gap-1" testID="approval-details">
            {location ? <Line label={t('ApprovalWhere')}>{location}</Line> : null}
            {description ? <Line label={t('ApprovalNote')}>{description}</Line> : null}
          </View>
        ) : null}
      </View>
    );
  }

  if (approval.kind === 'CALENDAR_TASK') {
    const { date, time, note } = approval.detail;
    return (
      <View className="gap-1">
        <Line label={t('ApprovalWhen')}>
          {formatDay(date, i18n.language)}
          {time ? ` · ${time}` : ''}
        </Line>
        {open && note ? (
          <View testID="approval-details">
            <Line label={t('ApprovalNote')}>{note}</Line>
          </View>
        ) : null}
      </View>
    );
  }

  if (approval.kind === 'BEFREE_ACTION') {
    // A change to the finance ledger. Everything beFree will be given is on show without a
    // tap: nobody should say yes to an amount they had to open the card to see.
    const { toolTitle, arguments: given } = approval.detail;
    return (
      <View className="gap-1" testID="approval-befree">
        <Line label={t('ApprovalBefreeAction')}>{toolTitle}</Line>
        {befreeArgumentLines(given).map((line) => (
          <Line key={line.name} label={line.label}>
            {line.value}
          </Line>
        ))}
      </View>
    );
  }

  if (approval.kind === 'NOTION_ACTION') {
    // A change in the Notion workspace. Every value is on show; a page's text is cut to a few
    // lines until the card is opened, so a long page does not bury the two buttons.
    const { toolTitle, arguments: given } = approval.detail;
    return (
      <View className="gap-1" testID="approval-notion">
        <Line label={t('ApprovalNotionAction')}>{toolTitle}</Line>
        {notionArgumentLines(given).map((line) =>
          line.long ? (
            <View key={line.name} className="gap-1">
              <Text className="text-[13px] font-semibold leading-[18px] text-text-3">{line.label}</Text>
              <View className="rounded-control border border-border bg-bg px-3 py-2">
                <Text
                  numberOfLines={open ? undefined : NOTION_TEXT_LINES}
                  className="text-[13px] leading-[19px] text-text"
                  testID="approval-notion-text"
                >
                  {line.value}
                </Text>
              </View>
            </View>
          ) : (
            <Line key={line.name} label={line.label}>
              {line.value}
            </Line>
          ),
        )}
      </View>
    );
  }

  // A kind this build has never heard of: the title above still says what it is.
  return null;
}

/** How much of a page's text a closed Notion card shows. */
const NOTION_TEXT_LINES = 6;

/** Whether a tap has anything more to show, and how the control is worded for this kind. */
function moreToShow(approval: Approval): { show: string; hide: string } | null {
  if (approval.kind === 'GMAIL_SEND') return { show: 'ApprovalShowBody', hide: 'ApprovalHideBody' };
  const details = { show: 'ApprovalShowDetails', hide: 'ApprovalHideDetails' };
  if (approval.kind === 'GOOGLE_CALENDAR_EVENT') {
    return approval.detail.location || approval.detail.description ? details : null;
  }
  if (approval.kind === 'CALENDAR_TASK') return approval.detail.note ? details : null;
  if (approval.kind === 'NOTION_ACTION') {
    return notionArgumentLines(approval.detail.arguments).some((line) => line.long) ? details : null;
  }
  return null;
}

/** Where the result lives once it is done: a Google page, a Notion page, or a screen of the app. */
function ResultLink({ approval, onInternalLink }: { approval: Approval; onInternalLink?: (href: string) => void }) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  const link = approval.link;
  if (!link) return null;

  const row = 'min-h-[44px] flex-row items-center gap-1 self-start rounded-control active:opacity-70';
  // An app route goes through the caller: inside the assistant sheet the sheet has to close on
  // the way. With no caller to take it there is nowhere to go, so no link is drawn.
  if (link.startsWith('/')) {
    if (!onInternalLink) return null;
    return (
      <Pressable accessibilityRole="link" onPress={() => onInternalLink(link)} className={row} testID="approval-link">
        <Text className="text-[13px] font-semibold text-accent">{t('ApprovalOpenBeyou')}</Text>
        <ChevronRight size={14} color={theme.accent} />
      </Pressable>
    );
  }
  // Anything else leaves the app, and only as http(s): the server writes this, but a link is
  // not where to trust it.
  if (!/^https?:\/\//i.test(link)) return null;
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => {
        Linking.openURL(link).catch(() => notify.error(t('UnexpectedError')));
      }}
      className={row}
      testID="approval-link"
    >
      <Text className="text-[13px] font-semibold text-accent">
        {t(approval.kind === 'NOTION_ACTION' ? 'ApprovalOpenNotion' : 'ApprovalOpenGoogle')}
      </Text>
      <ExternalLink size={13} color={theme.accent} />
    </Pressable>
  );
}

type ApprovalCardProps = {
  approval: Approval;
  /** Takes the person to an app route. In the assistant sheet it also closes the sheet. */
  onInternalLink?: (href: string) => void;
  /** A fixed width, for a card inside a chat bubble that sizes itself by its content. */
  width?: number;
};

/**
 * One thing the assistant wants to do outside Beyou, waiting for a yes or a no.
 *
 * The same card in the tray and inside the conversation that queued it, reading the same
 * slice, so deciding in one place settles the other. Once decided it says how it ended: done
 * with a link, rejected, expired, or failed with the reason.
 *
 * `FAILED` is final. An approval that is still `PENDING` and carries an `errorKey` is not: it
 * was approved and could not run yet, so it says why and both buttons stay.
 */
export default function ApprovalCard({ approval, onInternalLink, width }: ApprovalCardProps) {
  const { t, i18n } = useTranslation();
  const { theme } = useBeyouTheme();
  const dispatch = useDispatch<AppDispatch>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  // The ref is what blocks a second tap. State is too late for that: two taps can land before
  // the first one's render, and approving twice would run the action twice.
  const busyRef = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const Icon = KIND_ICON[approval.kind] ?? CalendarClock;
  const pending = approval.status === 'PENDING';
  const more = moreToShow(approval);
  // A beFree card says the shared connection errors in beFree's words.
  const errorKey = approvalErrorKey(approval);

  const decide = async (decision: 'approve' | 'reject') => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(decision);
    const response = await dispatch(decideApproval(approval.id, decision, t));
    busyRef.current = false;
    if (mounted.current) setBusy(null);
    const answered = response.success;
    if (!answered) {
      // A refusal by the server (already decided, expired, gone) or a request that died.
      notify.error(getFriendlyErrorMessage(t, response.error));
      return;
    }
    // FAILED, and PENDING with a reason, are not toasts: the card itself says why.
    if (answered.status === 'DONE') notify.success(t('ApprovalDoneToast'));
    else if (answered.status === 'REJECTED') notify.info(t('ApprovalRejectedToast'));
  };

  const statusTone =
    approval.status === 'DONE'
      ? { box: 'bg-success/10', text: 'text-success' }
      : approval.status === 'FAILED'
        ? { box: 'bg-danger/10', text: 'text-danger' }
        : { box: 'bg-surface-2', text: 'text-text-2' };

  return (
    <View
      className={`gap-2 rounded-card border bg-surface px-3.5 py-3 ${pending ? 'border-accent/50' : 'border-border'}`}
      style={width ? { width } : undefined}
      testID={`approval-card-${approval.id}`}
    >
      <View className="flex-row items-center gap-2">
        <IconTile size={28}>
          <Icon size={15} color={theme.accent} />
        </IconTile>
        <Text numberOfLines={1} className="min-w-0 flex-1 text-[11.5px] font-semibold uppercase text-text-3">
          {t(`ApprovalKind${approval.kind}`, { defaultValue: '' })}
        </Text>
        {!pending ? (
          <View className={`shrink-0 rounded-full px-2 py-0.5 ${statusTone.box}`} testID="approval-status">
            <Text className={`text-[11px] font-semibold ${statusTone.text}`}>
              {t(`ApprovalStatus${approval.status}`, { defaultValue: '' })}
            </Text>
          </View>
        ) : null}
      </View>

      <Text accessibilityRole="header" className="text-[14.5px] font-semibold leading-[20px] text-text">
        {approval.title}
      </Text>

      {approval.detail ? <Detail approval={approval} open={open} /> : null}

      {approval.detail && more ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((value) => !value)}
          hitSlop={{ top: 8, bottom: 8 }}
          className="flex-row items-center gap-1 self-start py-1 active:opacity-70"
          testID="approval-details-toggle"
        >
          {open ? <ChevronUp size={14} color={theme.accent} /> : <ChevronDown size={14} color={theme.accent} />}
          <Text className="text-[12.5px] font-semibold text-accent">{t(open ? more.hide : more.show)}</Text>
        </Pressable>
      ) : null}

      {approval.reason ? (
        <Text className="text-[13px] leading-[18px] text-text-2">
          <Text className="font-semibold text-text-3">{t('ApprovalReasonLabel')}: </Text>
          {approval.reason}
        </Text>
      ) : null}

      {approval.origin === 'PASS' ? <Text className="text-[12px] text-text-3">{t('ApprovalFromPass')}</Text> : null}

      {/* Approved, and held: nothing ran because something has to be fixed first. The reason is
          the server's key, and the two buttons stay so it can be tried again. */}
      {pending && errorKey ? (
        <Text accessibilityRole="alert" className="text-[13px] leading-[18px] text-danger" testID="approval-error">
          {t('ApprovalBlockedDetail')} {t(errorKey, { defaultValue: t('UnexpectedError') })}
        </Text>
      ) : null}

      {pending ? (
        <View className="mt-1 gap-1.5">
          <View className="flex-row gap-2">
            <Button
              text={t('ApprovalReject')}
              mode="ghost"
              size="auto"
              className="flex-1 px-3"
              submitting={busy === 'reject'}
              disabled={busy !== null}
              onPress={() => void decide('reject')}
              testID="approval-reject"
            />
            <Button
              text={t('ApprovalApprove')}
              mode="primary"
              size="auto"
              className="flex-1 px-3"
              submitting={busy === 'approve'}
              disabled={busy !== null}
              onPress={() => void decide('approve')}
              testID="approval-approve"
            />
          </View>
          {busy ? (
            <Text accessibilityLiveRegion="polite" className="text-[12px] text-text-3" testID="approval-working">
              {t('ApprovalWorking')}
            </Text>
          ) : approval.expiresAt ? (
            <Text className="text-[12px] text-text-3">
              {t('ApprovalExpires', { when: formatInstant(approval.expiresAt, i18n.language) })}
            </Text>
          ) : null}
        </View>
      ) : null}

      {approval.status === 'DONE' ? <ResultLink approval={approval} onInternalLink={onInternalLink} /> : null}

      {approval.status === 'EXPIRED' ? (
        <Text className="text-[13px] leading-[18px] text-text-2">{t('ApprovalExpiredDetail')}</Text>
      ) : null}

      {approval.status === 'FAILED' ? (
        <Text accessibilityRole="alert" className="text-[13px] leading-[18px] text-danger" testID="approval-error">
          {t('ApprovalFailedDetail')}
          {/* The server names the reason with a key the locale files carry. One it sent that they
              do not falls back to the general sentence, never the raw key. */}
          {errorKey ? ` ${t(errorKey, { defaultValue: t('UnexpectedError') })}` : ''}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The approval a chat segment points at, drawn where the tool ran.
 *
 * The segment only carries an id; the card is whatever the queue says about it right now. An
 * id the queue does not hold gets one fresh read (the tool may have queued it a second ago),
 * and after that the chip the tool would have been, with a line saying it was settled long ago.
 */
export function ApprovalInline({
  approvalId,
  fallback,
  onInternalLink,
  width,
}: {
  approvalId: string;
  /** What the tool looks like without a card: its chip. */
  fallback: ReactNode;
  onInternalLink?: (href: string) => void;
  width?: number;
}) {
  const { t } = useTranslation();
  const dispatch = useDispatch<AppDispatch>();
  const { approvals } = useInbox();
  const approval = findApproval(approvals, approvalId);
  const missing = approvals !== null && !approval;
  // True once the fresh read has answered, so "decided a while ago" is not flashed at a card
  // that is about to arrive.
  const [looked, setLooked] = useState(false);

  useEffect(() => {
    if (!missing) return undefined;
    let live = true;
    void dispatch(lookForApproval(approvalId, t)).then(() => {
      if (live) setLooked(true);
    });
    return () => {
      live = false;
    };
  }, [missing, approvalId, dispatch, t]);

  if (approval) return <ApprovalCard approval={approval} onInternalLink={onInternalLink} width={width} />;
  return (
    <View className="gap-1">
      {fallback}
      {missing && looked ? (
        <Text className="text-[12px] text-text-3" testID="approval-old">
          {t('ApprovalOld')}
        </Text>
      ) : null}
    </View>
  );
}
