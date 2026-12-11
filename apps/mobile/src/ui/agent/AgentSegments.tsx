import { ActivityIndicator, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  BookHeart,
  Brain,
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronRight,
  Folder,
  ListChecks,
  NotebookPen,
  Repeat,
  Settings,
  StickyNote,
  Target,
  Trophy,
  X,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import type { agentSegment } from '@beyou/types/agent/chatType';
import type { DiagramSpec } from '@beyou/types/notebook/diagram';
import {
  isDiagramTool,
  isReadTool,
  toolDestination,
  type ToolDestination,
  type ToolDestinationKey,
} from '@beyou/state/agent/toolRegistry';
import { useBeyouTheme } from '../../theme/ThemeProvider';
import IconTile from '../IconTile';
import AgentMarkdown from './AgentMarkdown';
import { ApprovalInline } from '../../connections/ApprovalCard';
import DiagramCard from '../../notebook/diagram/DiagramCard';
import DiagramNative from '../../notebook/diagram/DiagramNative';

type OnInternalLink = (href: string) => void;

/** Where each write tool points: route + icon + link label. */
type Destination = ToolDestination & { Icon: LucideIcon };

/**
 * The icon for each screen a write card links to. Which screen a tool points at is the shared
 * registry's call (`toolDestination` in @beyou/state), the one web reads too.
 */
const ICONS: Record<ToolDestinationKey, LucideIcon> = {
  habits: Repeat,
  categories: Folder,
  tasks: ListChecks,
  goals: Trophy,
  routines: CalendarDays,
  mood: BookHeart,
  notebook: NotebookPen,
  configuration: Settings,
  focus: Target,
  ideas: StickyNote,
  calendar: CalendarCheck,
  // The icon the bottom bar uses for the screen.
  secondBrain: Brain,
};

export function destinationFor(tool: string | undefined): Destination | null {
  const destination = toolDestination(tool);
  return destination ? { ...destination, Icon: ICONS[destination.key] } : null;
}

/** A read tool, in flight or failed: a quiet chip. */
function ToolChip({ segment }: { segment: agentSegment }) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  const label = t(`AgentTool.${segment.tool}`, segment.tool ?? '');
  const failed = !!segment.error;
  const running = segment.status === 'started';

  return (
    <View
      className={`flex-row items-center gap-2 self-start rounded-full border px-3 py-1.5 ${
        failed ? 'border-danger/30 bg-danger/10' : 'border-border'
      }`}
    >
      {running ? (
        <ActivityIndicator size="small" color={theme.accent} />
      ) : failed ? (
        <X size={13} color={theme.danger} />
      ) : (
        <Check size={13} color={theme.success} />
      )}
      <Text className={`font-mono text-[11px] ${failed ? 'text-danger' : 'text-text-2'}`}>
        {label}
        {failed ? ` · ${t('AgentToolFailed')}` : ''}
      </Text>
    </View>
  );
}

/**
 * An entity created or changed: a card with the icon, what happened, and a link
 * to the section it lives in — one tap to check the agent's work.
 *
 * The link label is the destination section's name because the tool only reports
 * the DOMAIN it touched, not the entity's name: promising "see goal X" with data
 * we do not have would be making it up.
 */
function ToolActionCard({
  segment,
  destination,
  onInternalLink,
}: {
  segment: agentSegment;
  destination: Destination;
  onInternalLink?: OnInternalLink;
}) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  const { Icon } = destination;
  const label = t(`AgentTool.${segment.tool}`, segment.tool ?? '');
  const target = t(destination.labelKey);

  return (
    // The link wraps to its own line instead of squeezing the label: React Native
    // gives every flex child `flexShrink: 0`, so the link kept its full width and
    // the label absorbed all of it — "Hábito adicionado à rotina" came out as a
    // narrow column of one-word lines. Same two-line break RoutineItem uses when
    // the row does not fit 390px.
    <View className="max-w-[92%] flex-row flex-wrap items-center gap-x-2.5 gap-y-1 self-start rounded-card border border-border bg-bg px-3 py-2.5">
      <IconTile size={32}>
        <Icon size={16} color={theme.accent} />
      </IconTile>
      <Text className="min-w-[9rem] flex-1 text-[13px] font-semibold text-text">{label}</Text>
      {onInternalLink ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={target}
          onPress={() => onInternalLink(destination.route)}
          className="ml-auto flex-row items-center gap-0.5 rounded-control px-1 py-0.5 active:bg-surface-2"
        >
          <Text className="text-[11px] font-semibold text-accent">{target}</Text>
          <ChevronRight size={13} color={theme.accent} />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * How wide a card inside an assistant bubble can be. The bubble is sized by its content, so a
 * diagram measuring it would shrink with every layout pass; this works the width out from the
 * thread instead: AgentChatModal's `px-3` around the thread, the bubble's 92% cap and its `px-3.5`.
 */
function useBubbleCardWidth() {
  const { width } = useWindowDimensions();
  return Math.max(220, Math.floor((width - 24) * 0.92 - 28));
}

/**
 * `showDiagram`: the diagram the assistant drew, as a card. It comes from the model's own
 * knowledge (the agent does not read notes to draw), so the chip says so.
 */
function ShownDiagram({ diagram }: { diagram: DiagramSpec }) {
  const width = useBubbleCardWidth();
  return <DiagramCard spec={diagram} source="ai" width={width} testID="agent-diagram" />;
}

/** `addStudyDiagram`: the diagram went into a page; a small preview and the way there. */
function AddedDiagram({
  segment,
  diagram,
  onInternalLink,
}: {
  segment: agentSegment;
  diagram: DiagramSpec;
  onInternalLink?: OnInternalLink;
}) {
  const { t } = useTranslation();
  const { theme } = useBeyouTheme();
  const width = useBubbleCardWidth();
  const pageId = segment.pageId;

  return (
    <View
      className="gap-2.5 self-start rounded-card border border-border bg-surface p-3"
      style={{ width }}
      testID="agent-diagram-added"
    >
      <View className="flex-row items-center gap-2.5">
        <IconTile size={32}>
          <NotebookPen size={16} color={theme.accent} />
        </IconTile>
        <Text className="min-w-0 flex-1 text-[13px] font-semibold text-text">
          {t('DiagramToolAdded', { title: segment.pageTitle ?? '' })}
        </Text>
      </View>
      {/* Card padding (p-3) and the inset's own (px-1), on both sides. */}
      <View className="rounded-control bg-bg px-1 py-1">
        <DiagramNative spec={diagram} width={width - 32} maxHeight={150} testID="agent-diagram-added-preview" />
      </View>
      {pageId && onInternalLink ? (
        <Pressable
          onPress={() => onInternalLink(`/notebook/${pageId}`)}
          accessibilityRole="link"
          className="h-11 flex-row items-center justify-center gap-1 rounded-xl border border-border bg-surface active:bg-surface-2"
          testID="agent-diagram-open-page"
        >
          <Text className="text-[14px] font-semibold text-accent">{t('DiagramOpenPage')}</Text>
          <ChevronRight size={15} color={theme.accent} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** The approval card for a tool segment, at the width a card inside a bubble can take. */
function QueuedApproval({
  approvalId,
  segment,
  onInternalLink,
}: {
  approvalId: string;
  segment: agentSegment;
  onInternalLink?: OnInternalLink;
}) {
  const width = useBubbleCardWidth();
  return (
    <ApprovalInline
      approvalId={approvalId}
      fallback={<ToolChip segment={segment} />}
      onInternalLink={onInternalLink}
      width={width}
    />
  );
}

function ToolSegment({
  segment,
  onInternalLink,
}: {
  segment: agentSegment;
  onInternalLink?: OnInternalLink;
}) {
  // A diagram tool that finished with its diagram is drawn; in flight or failed, it falls through
  // to the chip like any other tool.
  if (isDiagramTool(segment.tool) && segment.diagram && segment.status !== 'started' && !segment.error) {
    return segment.tool === 'addStudyDiagram' ? (
      <AddedDiagram segment={segment} diagram={segment.diagram} onInternalLink={onInternalLink} />
    ) : (
      <ShownDiagram diagram={segment.diagram} />
    );
  }

  // A tool that queued something for the person's OK carries the id of that approval, whatever
  // the tool is called: the assistant's own pass stores segments under names the registry has
  // never heard of. The card is drawn right here with what the queue says about it now, waiting
  // with its two buttons or how it ended. Until the queue knows the id it is the tool's chip.
  if (segment.approvalId && !segment.error && segment.status !== 'started') {
    return (
      <QueuedApproval approvalId={segment.approvalId} segment={segment} onInternalLink={onInternalLink} />
    );
  }

  const destination = destinationFor(segment.tool);
  const isWrite =
    !!segment.tool &&
    !isReadTool(segment.tool) &&
    segment.status !== 'started' &&
    !segment.error &&
    !!destination;

  return isWrite ? (
    <ToolActionCard
      segment={segment}
      destination={destination as Destination}
      onInternalLink={onInternalLink}
    />
  ) : (
    <ToolChip segment={segment} />
  );
}

/**
 * Renders an assistant turn as its ordered segments — text as markdown, tools
 * as chips (reads, in-flight, failures), action cards (writes) or approval cards
 * (something queued for the person's OK), interleaved as they happened, and the
 * two diagram tools as diagram cards. Live streaming and persisted.
 */
export default function AgentSegments({
  segments,
  onInternalLink,
}: {
  segments: agentSegment[];
  onInternalLink?: OnInternalLink;
}) {
  return (
    <View className="gap-2">
      {segments.map((segment, index) =>
        segment.type === 'tool' ? (
          <ToolSegment key={index} segment={segment} onInternalLink={onInternalLink} />
        ) : (
          <AgentMarkdown key={index} text={segment.text ?? ''} onInternalLink={onInternalLink} />
        ),
      )}
    </View>
  );
}
