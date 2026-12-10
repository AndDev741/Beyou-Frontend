import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronUp, Inbox } from "lucide-react";
import ApprovalCard from "./ApprovalCard";
import { refreshInbox, useInbox } from "./connectionsStore";

type ApprovalsTrayProps = {
    /** In the chat panel an app link closes the panel on its way; on the page it just navigates. */
    onInternalLink?: (href: string) => void;
    className?: string;
};

/**
 * "Waiting for you": what the assistant queued and has not been answered yet.
 *
 * It sits above the conversation, because the assistant never waits for an answer. It queues,
 * carries on, and the person decides whenever they look. With nothing waiting and nothing
 * decided lately the tray is not drawn at all, and the page is just the chat.
 *
 * A card answered here stays where it is and says how it ended, for the rest of this visit. It
 * joins "Decided recently" the next time the tray is opened, so a failed approval is read
 * where it was pressed instead of vanishing into a folded list.
 */
export default function ApprovalsTray({ onInternalLink, className = "" }: ApprovalsTrayProps) {
    const { t } = useTranslation();
    const { approvals, inboxFailed } = useInbox();
    const headingId = useId();
    const listId = useId();
    const recentId = useId();
    const [open, setOpen] = useState(true);
    const [recentOpen, setRecentOpen] = useState(false);
    // The order each card was first seen in, and which of them were waiting at the time. A card
    // answered during this visit is still in `seenWaiting`, which is what keeps it in place.
    const order = useRef<string[]>([]);
    const seenWaiting = useRef(new Set<string>());

    if (!approvals) {
        if (!inboxFailed) return null;
        return (
            <div
                role="alert"
                data-testid="approvals-failed"
                className={`flex flex-wrap items-center gap-3 rounded-card border border-border bg-surface px-3.5 py-2.5 text-[13px] text-text-2 ${className}`}
            >
                {t("ApprovalsLoadFailed")}
                <button
                    type="button"
                    onClick={() => void refreshInbox(t)}
                    className="rounded-control font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                    {t("TryAgain")}
                </button>
            </div>
        );
    }

    const { pending, recent } = approvals;
    for (const approval of pending) {
        seenWaiting.current.add(approval.id);
        if (!order.current.includes(approval.id)) order.current.push(approval.id);
    }
    const settledHere = recent.filter((approval) => seenWaiting.current.has(approval.id));
    const cards = [...pending, ...settledHere].sort(
        (a, b) => order.current.indexOf(a.id) - order.current.indexOf(b.id),
    );
    const earlier = recent.filter((approval) => !seenWaiting.current.has(approval.id));

    if (cards.length === 0 && earlier.length === 0) return null;

    return (
        <section
            aria-labelledby={headingId}
            data-testid="approvals-tray"
            className={`rounded-card border border-border bg-bg ${className}`}
        >
            <h2 id={headingId} className="text-[13.5px] font-semibold text-text">
                <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={listId}
                    onClick={() => setOpen((value) => !value)}
                    data-testid="approvals-tray-toggle"
                    className="flex w-full items-center gap-2 rounded-card px-3.5 py-2.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                    <Inbox size={15} aria-hidden="true" className={pending.length > 0 ? "text-accent" : "text-text-3"} />
                    <span className="flex-1" data-testid="approvals-tray-title" data-count={pending.length}>
                        {pending.length > 0 ? t("ApprovalsTitleCount", { count: pending.length }) : t("ApprovalsTitle")}
                    </span>
                    {open ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
                </button>
            </h2>

            {open && (
                <div id={listId} className="flex flex-col gap-2.5 px-3 pb-3">
                    {cards.length === 0 && (
                        <p className="px-0.5 text-[13px] text-text-2" data-testid="approvals-empty">
                            {t("ApprovalsEmpty")}
                        </p>
                    )}
                    {cards.map((approval) => (
                        <ApprovalCard key={approval.id} approval={approval} onInternalLink={onInternalLink} />
                    ))}

                    {earlier.length > 0 && (
                        <>
                            <button
                                type="button"
                                aria-expanded={recentOpen}
                                aria-controls={recentId}
                                onClick={() => setRecentOpen((value) => !value)}
                                data-testid="approvals-recent-toggle"
                                className="flex w-fit items-center gap-1 rounded-control px-0.5 py-0.5 text-[12.5px] font-semibold text-text-2 hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            >
                                {recentOpen ? (
                                    <ChevronUp size={14} aria-hidden="true" />
                                ) : (
                                    <ChevronDown size={14} aria-hidden="true" />
                                )}
                                {t("ApprovalsRecent")}
                            </button>
                            {recentOpen && (
                                <div id={recentId} className="flex flex-col gap-2.5" data-testid="approvals-recent">
                                    {earlier.map((approval) => (
                                        <ApprovalCard key={approval.id} approval={approval} onInternalLink={onInternalLink} />
                                    ))}
                                </div>
                            )}
                        </>
                    )}
                </div>
            )}
        </section>
    );
}
