import { useTranslation } from "react-i18next";
import {
    BookHeart,
    Brain,
    CalendarClock,
    CalendarDays,
    Check,
    ChevronRight,
    Folder,
    ListChecks,
    Loader2,
    NotebookPen,
    Repeat,
    Settings,
    StickyNote,
    Target,
    Trophy,
    X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { agentSegment } from "@beyou/types/agent/chatType";
import {
    isDiagramTool, isReadTool, toolDestination, type ToolDestination, type ToolDestinationKey,
} from "@beyou/state/agent/toolRegistry";
import AgentMarkdown from "./AgentMarkdown";
import { AgentDiagramAdded, AgentDiagramShown } from "./AgentDiagram";
import { ApprovalInline } from "../connections/ApprovalCard";

type OnInternalLink = (href: string) => void;

/** Where each write tool points: route + icon + link label. */
type Destination = ToolDestination & { Icon: LucideIcon };

/**
 * The icon for each screen a write card links to. Which screen a tool points at is the shared
 * registry's call (`toolDestination` in @beyou/state), the one mobile reads too.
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
    calendar: CalendarClock,
    // The icon the sidebar and the bottom bar use for the page.
    secondBrain: Brain,
};

export function destinationFor(tool: string | undefined): Destination | null {
    const destination = toolDestination(tool);
    return destination ? { ...destination, Icon: ICONS[destination.key] } : null;
}

/** A read tool, in flight or failed: a quiet chip. */
function ToolChip({ segment }: { segment: agentSegment }) {
    const { t } = useTranslation();
    const label = t(`AgentTool.${segment.tool}`, segment.tool ?? "");
    const failed = !!segment.error;
    const running = segment.status === "started";

    return (
        // A quiet chip, as in the mockup: what the tool did is context, not the
        // answer — it must not compete with the assistant's text.
        <div
            className={`flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11.5px] ${
                failed
                    ? "border-danger/30 bg-danger/10 text-danger"
                    : "border-border bg-surface text-text-3"
            }`}
        >
            {running ? (
                <Loader2 size={12} className="shrink-0 animate-spin text-accent" />
            ) : failed ? (
                <X size={12} className="shrink-0" />
            ) : (
                <Check size={12} className="shrink-0 text-success" />
            )}
            <span>
                {label}
                {failed && <span className="opacity-80"> · {t("AgentToolFailed")}</span>}
            </span>
        </div>
    );
}

/**
 * An entity created or changed: a card with the icon, what happened, and a link
 * to the section it lives in — one click to check the agent's work.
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
    const { Icon } = destination;
    const label = t(`AgentTool.${segment.tool}`, segment.tool ?? "");
    const target = t(destination.labelKey);

    return (
        <div className="flex max-w-[92%] items-center gap-2.5 rounded-card border border-border bg-bg px-3 py-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent">
                <Icon size={16} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 text-[13px] font-semibold text-text">{label}</span>
            {onInternalLink && (
                <button
                    type="button"
                    onClick={() => onInternalLink(destination.route)}
                    className="flex shrink-0 items-center gap-0.5 rounded-control px-1 py-0.5 text-[11px] font-semibold text-accent transition-colors duration-200 hover:bg-surface-2"
                >
                    {target}
                    <ChevronRight size={13} aria-hidden="true" />
                </button>
            )}
        </div>
    );
}

function ToolSegment({
    segment,
    onInternalLink,
}: {
    segment: agentSegment;
    onInternalLink?: OnInternalLink;
}) {
    // A finished diagram tool carries the diagram it drew: drawn here, before the chip-or-card
    // split. In flight, failed, or from a server that sent no diagram, it stays a chip.
    if (isDiagramTool(segment.tool) && segment.diagram && !segment.error && segment.status !== "started") {
        return segment.tool === "addStudyDiagram"
            ? <AgentDiagramAdded segment={segment} onInternalLink={onInternalLink} />
            : <AgentDiagramShown segment={segment} />;
    }
    // A tool that queued something for the person's OK carries the id of that approval. The
    // card is drawn right here, with whatever the queue says about it now: waiting with its two
    // buttons, or how it ended. Until the queue knows the id it is the tool's chip.
    if (segment.approvalId && !segment.error && segment.status !== "started") {
        return (
            <ApprovalInline
                approvalId={segment.approvalId}
                fallback={<ToolChip segment={segment} />}
                onInternalLink={onInternalLink}
            />
        );
    }
    const destination = destinationFor(segment.tool);
    const isWrite =
        !!segment.tool &&
        !isReadTool(segment.tool) &&
        segment.status !== "started" &&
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
 * Renders an assistant turn as its ordered segments: text runs as markdown,
 * tools as chips (reads, in-flight, failures), action cards (writes) or approval
 * cards (something queued for the person's OK), interleaved exactly as they happened. Used for both the live-streaming bubble
 * and persisted history.
 */
function AgentSegments({
    segments,
    onInternalLink,
}: {
    segments: agentSegment[];
    /** Navigates and CLOSES the panel — see `goToPage` in AgentPanel. */
    onInternalLink?: OnInternalLink;
}) {
    return (
        <div className="flex flex-col gap-2">
            {segments.map((segment, index) =>
                segment.type === "tool" ? (
                    <ToolSegment key={index} segment={segment} onInternalLink={onInternalLink} />
                ) : (
                    <AgentMarkdown
                        key={index}
                        text={segment.text ?? ""}
                        onInternalLink={onInternalLink}
                    />
                ),
            )}
        </div>
    );
}

export default AgentSegments;
