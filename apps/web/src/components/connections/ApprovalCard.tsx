import { useEffect, useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { CalendarClock, CalendarPlus, ChevronDown, ChevronUp, ExternalLink, FileText, Mail, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { getFriendlyErrorMessage } from "@beyou/api/apiError";
import type { Approval, ApprovalKind } from "@beyou/types/connections/connections";
import { approvalErrorKey, befreeArgumentLines } from "@beyou/state/connections/befreeRules";
import { notionArgumentLines } from "@beyou/state/connections/notionRules";
import Button from "../Button";
import { decideApproval, findApproval, lookForApproval, useInbox } from "./connectionsStore";

const KIND_ICON: Record<ApprovalKind, LucideIcon> = {
    GOOGLE_CALENDAR_EVENT: CalendarPlus,
    GMAIL_SEND: Mail,
    CALENDAR_TASK: CalendarClock,
    BEFREE_ACTION: Wallet,
    NOTION_ACTION: FileText,
};

/**
 * A `yyyy-MM-dd` as the person reads a date. Built from its parts: `new Date("2026-12-11")` is
 * midnight UTC, which is still the 10th for anyone west of Greenwich.
 */
function formatDay(day: string, language: string): string {
    const [year, month, date] = day.split("-").map(Number);
    if (!year || !month || !date) return day;
    return new Date(year, month - 1, date).toLocaleDateString(language, {
        weekday: "short",
        day: "numeric",
        month: "short",
    });
}

function formatInstant(iso: string, language: string): string {
    const instant = new Date(iso);
    if (Number.isNaN(instant.getTime())) return iso;
    return instant.toLocaleString(language, {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
    });
}

function Line({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex gap-2 text-[13px] leading-snug">
            <dt className="shrink-0 font-semibold text-text-3">{label}</dt>
            <dd className="min-w-0 break-words text-text">{children}</dd>
        </div>
    );
}

/** The detail of one approval, worded for a person: when and where, or who gets the email. */
function Detail({ approval }: { approval: Approval }) {
    const { t, i18n } = useTranslation();
    const bodyId = useId();
    const [bodyOpen, setBodyOpen] = useState(false);

    if (approval.kind === "GMAIL_SEND") {
        const { to, subject, body, replyToMessageId } = approval.detail;
        return (
            <>
                <dl className="flex flex-col gap-1">
                    <Line label={t("ApprovalTo")}>{to.join(", ")}</Line>
                    <Line label={t("ApprovalSubject")}>{subject}</Line>
                </dl>
                {replyToMessageId && <p className="text-[12.5px] text-text-3">{t("ApprovalIsReply")}</p>}
                {/* The whole text is one tap away and never sent unread by accident. */}
                <button
                    type="button"
                    aria-expanded={bodyOpen}
                    aria-controls={bodyId}
                    onClick={() => setBodyOpen((open) => !open)}
                    data-testid="approval-body-toggle"
                    className="flex w-fit items-center gap-1 rounded-control py-0.5 text-[12.5px] font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                    {bodyOpen ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                    {t(bodyOpen ? "ApprovalHideBody" : "ApprovalShowBody")}
                </button>
                {bodyOpen && (
                    <p
                        id={bodyId}
                        data-testid="approval-body"
                        className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-control border border-border bg-bg px-3 py-2 text-[13px] leading-relaxed text-text"
                    >
                        {body}
                    </p>
                )}
            </>
        );
    }

    if (approval.kind === "GOOGLE_CALENDAR_EVENT") {
        const { date, start, end, location, description } = approval.detail;
        const hours = start ? (end ? `${start}–${end}` : start) : t("ApprovalAllDay");
        return (
            <dl className="flex flex-col gap-1">
                <Line label={t("ApprovalWhen")}>
                    {formatDay(date, i18n.language)} · {hours}
                </Line>
                {location && <Line label={t("ApprovalWhere")}>{location}</Line>}
                {description && <Line label={t("ApprovalNote")}>{description}</Line>}
            </dl>
        );
    }

    if (approval.kind === "BEFREE_ACTION") {
        // Everything the ledger will be given is on the card. An approval is for these values.
        const { toolTitle, arguments: given } = approval.detail;
        return (
            <dl className="flex flex-col gap-1" data-testid="approval-befree">
                <Line label={t("ApprovalBefreeAction")}>{toolTitle}</Line>
                {befreeArgumentLines(given).map((line) => (
                    <Line key={line.name} label={line.label}>
                        {line.value}
                    </Line>
                ))}
            </dl>
        );
    }

    if (approval.kind === "NOTION_ACTION") {
        // Everything Notion will be given is on the card: an approval is for these values. A
        // page's text can be long, so it gets a box of its own that scrolls.
        const { toolTitle, arguments: given } = approval.detail;
        return (
            <dl className="flex flex-col gap-1" data-testid="approval-notion">
                <Line label={t("ApprovalNotionAction")}>{toolTitle}</Line>
                {notionArgumentLines(given).map((line) =>
                    line.long ? (
                        <div key={line.name} className="flex flex-col gap-1 text-[13px] leading-snug">
                            <dt className="font-semibold text-text-3">{line.label}</dt>
                            <dd
                                data-testid="approval-notion-text"
                                className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-control border border-border bg-bg px-3 py-2 leading-relaxed text-text"
                            >
                                {line.value}
                            </dd>
                        </div>
                    ) : (
                        <Line key={line.name} label={line.label}>
                            {line.value}
                        </Line>
                    ),
                )}
            </dl>
        );
    }

    if (approval.kind === "CALENDAR_TASK") {
        const { date, time, note } = approval.detail;
        return (
            <dl className="flex flex-col gap-1">
                <Line label={t("ApprovalWhen")}>
                    {formatDay(date, i18n.language)}
                    {time ? ` · ${time}` : ""}
                </Line>
                {note && <Line label={t("ApprovalNote")}>{note}</Line>}
            </dl>
        );
    }

    // A kind this build has never heard of: the title above still says what it is.
    return null;
}

/** Where the result lives once it is done: a Google page, a Notion page, or a page of the app. */
function ResultLink({ approval, onInternalLink }: { approval: Approval; onInternalLink?: (href: string) => void }) {
    const { t } = useTranslation();
    const link = approval.link;
    if (!link) return null;
    const className =
        "flex w-fit items-center gap-1 rounded-control py-0.5 text-[12.5px] font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

    // A path is a page of the app (Beyou's own calendar). Anything else has to be a web
    // address, and only http(s): the server writes this, but a link is not where to trust it.
    if (link.startsWith("/")) {
        return onInternalLink ? (
            <button type="button" onClick={() => onInternalLink(link)} className={className} data-testid="approval-link">
                {t("ApprovalOpenBeyou")}
            </button>
        ) : (
            <Link to={link} className={className} data-testid="approval-link">
                {t("ApprovalOpenBeyou")}
            </Link>
        );
    }
    if (!/^https?:\/\//i.test(link)) return null;
    return (
        <a href={link} target="_blank" rel="noreferrer" className={className} data-testid="approval-link">
            {t(approval.kind === "NOTION_ACTION" ? "ApprovalOpenNotion" : "ApprovalOpenGoogle")}
            <ExternalLink size={12} aria-hidden="true" />
        </a>
    );
}

type ApprovalCardProps = {
    approval: Approval;
    /** In a chat, an app link closes the panel on its way. Elsewhere it is a plain link. */
    onInternalLink?: (href: string) => void;
    className?: string;
};

/**
 * One thing the assistant wants to do outside Beyou, waiting for a yes or a no.
 *
 * The same card in the tray above the thread and inside the conversation that queued it,
 * reading the same store, so deciding in one place settles the other. Once decided it keeps
 * its place and says how it ended: done with a link, rejected, expired, or failed with the
 * reason.
 *
 * `FAILED` is final. An approval that is still `PENDING` and carries an `errorKey` is not: it
 * was approved and could not run yet, so it says why and can be approved again.
 */
export default function ApprovalCard({ approval, onInternalLink, className = "" }: ApprovalCardProps) {
    const { t, i18n } = useTranslation();
    const titleId = useId();
    const [busy, setBusy] = useState(false);
    const Icon = KIND_ICON[approval.kind] ?? CalendarClock;
    const pending = approval.status === "PENDING";
    const errorKey = approvalErrorKey(approval);

    const decide = async (decision: "approve" | "reject") => {
        setBusy(true);
        const response = await decideApproval(approval.id, decision, t);
        setBusy(false);
        // A refusal by the server (already decided, expired, gone). A FAILED answer is not an
        // error here: the approval came back, and the card shows why it did not go through.
        if (!response.success) toast.error(getFriendlyErrorMessage(t, response.error));
    };

    return (
        <article
            aria-labelledby={titleId}
            data-testid="approval-card"
            data-approval-id={approval.id}
            data-status={approval.status}
            className={`flex flex-col gap-2 rounded-card border bg-surface px-3.5 py-3 text-left ${
                pending ? "border-accent/50" : "border-border"
            } ${className}`}
        >
            <header className="flex items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent">
                    <Icon size={15} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold uppercase tracking-wide text-text-3">
                    {t(`ApprovalKind${approval.kind}`)}
                </span>
                {!pending && (
                    <span
                        data-testid="approval-status"
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            approval.status === "DONE"
                                ? "bg-success/10 text-success"
                                : approval.status === "FAILED"
                                  ? "bg-danger/10 text-danger"
                                  : "bg-surface-2 text-text-2"
                        }`}
                    >
                        {t(`ApprovalStatus${approval.status}`)}
                    </span>
                )}
            </header>

            <h3 id={titleId} className="break-words text-[14.5px] font-semibold leading-snug text-text">
                {approval.title}
            </h3>

            <Detail approval={approval} />

            {approval.reason && (
                <p className="text-[13px] leading-snug text-text-2">
                    <span className="font-semibold text-text-3">{t("ApprovalReasonLabel")}: </span>
                    {approval.reason}
                </p>
            )}

            {approval.origin === "PASS" && <p className="text-[12px] text-text-3">{t("ApprovalFromPass")}</p>}

            {/* Approved, and held: nothing ran because something has to be fixed first. The
                reason is the server's key, and the two buttons stay so it can be tried again. */}
            {pending && errorKey && (
                <p role="alert" data-testid="approval-error" className="text-[13px] leading-snug text-danger">
                    {t("ApprovalBlockedDetail")} {t(errorKey, { defaultValue: t("UnexpectedError") })}
                </p>
            )}

            {pending && (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Button
                        text={t("ApprovalApprove")}
                        mode="primary"
                        size="small"
                        type="button"
                        disabled={busy}
                        onClick={() => void decide("approve")}
                        testId="approval-approve"
                    />
                    <Button
                        text={t("ApprovalReject")}
                        mode="ghost"
                        size="small"
                        type="button"
                        disabled={busy}
                        onClick={() => void decide("reject")}
                        testId="approval-reject"
                    />
                    {busy ? (
                        <span role="status" className="text-[12px] text-text-3">
                            {t("ApprovalWorking")}
                        </span>
                    ) : (
                        approval.expiresAt && (
                            <span className="text-[12px] text-text-3">
                                {t("ApprovalExpires", { when: formatInstant(approval.expiresAt, i18n.language) })}
                            </span>
                        )
                    )}
                </div>
            )}

            {approval.status === "DONE" && <ResultLink approval={approval} onInternalLink={onInternalLink} />}

            {approval.status === "EXPIRED" && (
                <p className="text-[13px] leading-snug text-text-2">{t("ApprovalExpiredDetail")}</p>
            )}

            {approval.status === "FAILED" && (
                <p role="alert" data-testid="approval-error" className="text-[13px] leading-snug text-danger">
                    {t("ApprovalFailedDetail")}{" "}
                    {/* The server names the reason with a key the locale files carry. One it sent
                        that they do not falls back to the general sentence, never the raw key. */}
                    {errorKey ? t(errorKey, { defaultValue: t("UnexpectedError") }) : ""}
                </p>
            )}
        </article>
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
}: {
    approvalId: string;
    /** What the tool looks like without a card: its chip. */
    fallback: ReactNode;
    onInternalLink?: (href: string) => void;
}) {
    const { t } = useTranslation();
    const { approvals } = useInbox();
    const approval = findApproval(approvals, approvalId);
    const missing = approvals !== null && !approval;
    // True once the fresh read has answered, so "decided a while ago" is not flashed at a card
    // that is about to arrive.
    const [looked, setLooked] = useState(false);

    useEffect(() => {
        if (!missing) return;
        let live = true;
        void lookForApproval(approvalId, t).then(() => {
            if (live) setLooked(true);
        });
        return () => {
            live = false;
        };
    }, [missing, approvalId, t]);

    if (approval) return <ApprovalCard approval={approval} onInternalLink={onInternalLink} className="max-w-[92%]" />;
    return (
        <div className="flex flex-col gap-1">
            {fallback}
            {missing && looked && <p className="text-[12px] text-text-3">{t("ApprovalOld")}</p>}
        </div>
    );
}
