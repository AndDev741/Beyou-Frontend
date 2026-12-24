import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { CalendarDays, FileText, Mail, Sparkles, TriangleAlert, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
    disconnectBefree,
    disconnectGoogle,
    disconnectNotion,
    runAgentPass,
    setAgentProactive,
    setBefreeLevel,
    setGoogleSourceLevel,
    setNotionLevel,
} from "@beyou/api/connections/connectionsApi";
import { getFriendlyErrorMessage } from "@beyou/api/apiError";
import {
    CONNECTION_LEVELS,
    GOOGLE_SOURCES,
    type AgentPassOutcome,
    type BefreeConnection,
    type ConnectionLevel,
    type ConnectionSourceState,
    type GoogleSource,
    type NotionConnection,
} from "@beyou/types/connections/connections";
import { befreeErrorKey } from "@beyou/state/connections/befreeRules";
import { connectionsPrivacyNoticeKey, notionErrorKey } from "@beyou/state/connections/notionRules";
import googleIcon from "../../assets/authentication/googleIcon.svg";
import Button from "../Button";
import Modal from "../modals/Modal";
import AiPrivacyNotice from "../agent/AiPrivacyNotice";
import { Shimmer } from "../secondBrain/Block";
import ConnectedAgents from "./ConnectedAgents";
import {
    ensureConnections,
    refreshConnections,
    refreshInbox,
    setConnections,
    setHome,
    startBefreeTrip,
    startGoogleTrip,
    startNotionTrip,
    useInbox,
} from "./connectionsStore";

type Levels = Record<GoogleSource, ConnectionLevel>;

/** A row of levels: one of Google's two apps, the beFree ledger, or a Notion workspace. */
type LevelSource = GoogleSource | "BEFREE" | "NOTION";

const SOURCE_ICON: Record<LevelSource, LucideIcon> = {
    GOOGLE_CALENDAR: CalendarDays,
    GMAIL: Mail,
    BEFREE: Wallet,
    NOTION: FileText,
};

/** What a first connection asks Google for: reading both. Acting is a choice made later. */
export const FIRST_CONNECT_LEVELS: Levels = { GOOGLE_CALENDAR: "READ", GMAIL: "READ" };

const levelsOf = (sources: ConnectionSourceState[]): Levels => {
    const levels: Levels = { GOOGLE_CALENDAR: "OFF", GMAIL: "OFF" };
    for (const { source, level } of sources) if (source in levels) levels[source] = level;
    return levels;
};

const tripLevels = (levels: Levels) => ({ calendar: levels.GOOGLE_CALENDAR, gmail: levels.GMAIL });

function formatInstant(iso: string, language: string): string {
    const instant = new Date(iso);
    if (Number.isNaN(instant.getTime())) return iso;
    return instant.toLocaleString(language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

type SourceRowProps = {
    source: LevelSource;
    level: ConnectionLevel;
    disabled: boolean;
    onChange: (level: ConnectionLevel) => void;
    /** The levels on offer. All three unless told otherwise. */
    options?: readonly ConnectionLevel[];
    /** The group's name for a screen reader, when the source's own name does not fit the sentence. */
    legend?: string;
};

/**
 * One outside source and its three levels. Native radios drawn as a segmented control, so the
 * arrow keys and the group's name come from the browser instead of being rebuilt here.
 */
function SourceRow({ source, level, disabled, onChange, options = CONNECTION_LEVELS, legend }: SourceRowProps) {
    const { t } = useTranslation();
    const name = t(`ConnectionsSource${source}`);
    const group = useId();
    const Icon = SOURCE_ICON[source];

    return (
        <li className="flex flex-col gap-2 md:flex-row md:items-start md:gap-3">
            <div className="flex min-w-0 flex-1 items-start gap-3">
                <Icon
                    size={18}
                    aria-hidden="true"
                    className={`mt-0.5 shrink-0 ${level === "OFF" ? "text-text-3" : "text-accent"}`}
                />
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-text">{name}</p>
                    <p className="mt-0.5 text-[13px] leading-snug text-text-2" data-testid={`connections-detail-${source}`}>
                        {t(`ConnectionsDetail${source}_${level}`)}
                    </p>
                </div>
            </div>
            <fieldset
                disabled={disabled}
                data-testid={`connections-level-${source}`}
                data-level={level}
                className="flex shrink-0 self-start rounded-control border border-border bg-bg p-0.5 disabled:opacity-60"
            >
                <legend className="sr-only">{legend ?? t("ConnectionsLevelFor", { source: name })}</legend>
                {options.map((option) => (
                    <label key={option} className="cursor-pointer">
                        <input
                            type="radio"
                            name={group}
                            value={option}
                            checked={level === option}
                            onChange={() => onChange(option)}
                            data-testid={`connections-level-${source}-${option}`}
                            className="peer sr-only"
                        />
                        <span className="block whitespace-nowrap rounded-[8px] px-2.5 py-1 text-[12.5px] font-semibold text-text-2 transition-colors duration-150 peer-checked:bg-accent peer-checked:text-on-accent peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
                            {t(`ConnectionsLevel${option}`)}
                        </span>
                    </label>
                ))}
            </fieldset>
        </li>
    );
}

/** The levels offered before a trip to beFree or Notion: there is nothing to switch off yet. */
const FIRST_TRIP_LEVELS = ["READ", "ACT"] as const;

/**
 * beFree, the finance ledger, for the accounts the server shows it to.
 *
 * It has its own sign-in, so connecting is a trip to beFree's screen and back, like Google's.
 * What the person allows there is the ceiling: asking for "Read and act" on a connection that
 * was only allowed to read answers 409 `CONNECTION_CONSENT_NEEDED`, and the block sends them to
 * beFree again.
 */
function BefreeApp({ befree }: { befree: BefreeConnection }) {
    const { t } = useTranslation();
    const confirmTitleId = useId();
    // What a first connection will ask for, until there is a connection to read it from.
    const [wanted, setWanted] = useState<"READ" | "ACT">("READ");
    const [busy, setBusy] = useState<"trip" | "level" | "disconnect" | null>(null);
    const [confirming, setConfirming] = useState(false);

    // The server's connection errors are worded for Google. Here they are said for beFree.
    const fail = (error?: Parameters<typeof getFriendlyErrorMessage>[1]) =>
        toast.error(
            getFriendlyErrorMessage(
                t,
                error?.errorKey ? { ...error, errorKey: befreeErrorKey(error.errorKey) } : error,
            ),
        );

    const goToBefree = async (level: ConnectionLevel) => {
        setBusy("trip");
        const error = await startBefreeTrip(level === "ACT" ? "ACT" : "READ", t);
        // Only reached when the trip did not start; otherwise the tab is already leaving.
        if (error) {
            fail(error);
            setBusy(null);
        }
    };

    const changeLevel = async (level: ConnectionLevel) => {
        if (!befree.connected) {
            setWanted(level === "ACT" ? "ACT" : "READ");
            return;
        }
        setBusy("level");
        const response = await setBefreeLevel(level, t);
        if (response.success) {
            setConnections(response.success);
        } else if (response.error?.errorKey === "CONNECTION_CONSENT_NEEDED") {
            toast.info(t("BefreeConsentNeeded"));
            await goToBefree(level);
            return;
        } else {
            fail(response.error);
        }
        setBusy(null);
    };

    const disconnect = async () => {
        setBusy("disconnect");
        const response = await disconnectBefree(t);
        setBusy(null);
        if (!response.success) {
            fail(response.error);
            return;
        }
        setConfirming(false);
        setConnections(response.success);
        setWanted("READ");
        toast.success(t("BefreeDisconnected"));
    };

    return (
        <div
            className="flex flex-col gap-4 border-t border-border pt-4"
            data-testid="befree-app"
            data-connected={befree.connected}
        >
            <div className="flex flex-wrap items-center gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent">
                    <Wallet size={15} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-text">{t("BefreeName")}</p>
                    <p className="text-[13px] leading-snug text-text-2" data-testid="befree-status">
                        {t(befree.connected ? "BefreeConnected" : "BefreeDetail")}
                    </p>
                </div>
                {befree.connected ? (
                    <Button
                        text={t("ConnectionsDisconnect")}
                        mode="ghost"
                        size="small"
                        type="button"
                        disabled={busy !== null}
                        onClick={() => setConfirming(true)}
                        testId="befree-disconnect"
                    />
                ) : (
                    <Button
                        text={t(busy === "trip" ? "BefreeConnecting" : "BefreeConnect")}
                        mode="primary"
                        size="small"
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void goToBefree(wanted)}
                        testId="befree-connect"
                    />
                )}
            </div>

            {befree.connected && befree.needsReconnect && (
                <div
                    role="alert"
                    data-testid="befree-reconnect-notice"
                    className="flex flex-wrap items-center gap-3 rounded-control border border-danger/30 bg-danger/10 px-3 py-2.5"
                >
                    <p className="min-w-0 flex-1 text-[13px] leading-snug text-text">{t("BefreeNeedsReconnect")}</p>
                    <Button
                        text={t(busy === "trip" ? "BefreeConnecting" : "ConnectionsReconnect")}
                        mode="primary"
                        size="small"
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void goToBefree(befree.level === "OFF" ? "READ" : befree.level)}
                        testId="befree-reconnect"
                    />
                </div>
            )}

            <ul className="flex flex-col gap-4">
                <SourceRow
                    source="BEFREE"
                    level={befree.connected ? befree.level : wanted}
                    options={befree.connected ? CONNECTION_LEVELS : FIRST_TRIP_LEVELS}
                    legend={t("BefreeLevelFor")}
                    disabled={busy !== null}
                    onChange={(level) => void changeLevel(level)}
                />
            </ul>

            {!befree.connected && (
                <p className="text-[12.5px] leading-snug text-text-2" data-testid="befree-hint">
                    {t("BefreeConnectHint")}
                </p>
            )}

            <Modal isOpen={confirming} onClose={() => setConfirming(false)} labelledBy={confirmTitleId} className="max-w-md">
                <h2 id={confirmTitleId} className="text-[15px] font-semibold tracking-[-0.01em] text-text">
                    {t("BefreeDisconnectConfirmTitle")}
                </h2>
                <p className="mt-1.5 text-[12.5px] leading-snug text-text-2">{t("BefreeDisconnectConfirmBody")}</p>
                <div className="mt-4 flex justify-end gap-2">
                    <Button text={t("Cancel")} mode="ghost" size="medium" type="button" onClick={() => setConfirming(false)} />
                    <Button
                        text={t("ConnectionsDisconnectConfirm")}
                        mode="danger"
                        size="medium"
                        type="button"
                        disabled={busy === "disconnect"}
                        onClick={() => void disconnect()}
                        testId="befree-disconnect-confirm"
                    />
                </div>
            </Modal>
        </div>
    );
}

/**
 * Notion, for the accounts the server shows it to.
 *
 * Connecting is a trip to Notion's screen and back, like Google's and beFree's: the person
 * signs in there and picks a workspace. Notion's screen has no reading-only choice, so the
 * level set here is the whole limit, and every level is on offer once connected without a
 * second trip.
 */
function NotionApp({ notion }: { notion: NotionConnection }) {
    const { t } = useTranslation();
    const confirmTitleId = useId();
    // What a first connection will ask for, until there is a connection to read it from.
    const [wanted, setWanted] = useState<"READ" | "ACT">("READ");
    const [busy, setBusy] = useState<"trip" | "level" | "disconnect" | null>(null);
    const [confirming, setConfirming] = useState(false);

    // The server's connection errors are worded for Google. Here they are said for Notion.
    const fail = (error?: Parameters<typeof getFriendlyErrorMessage>[1]) =>
        toast.error(
            getFriendlyErrorMessage(
                t,
                error?.errorKey ? { ...error, errorKey: notionErrorKey(error.errorKey) } : error,
            ),
        );

    const goToNotion = async (level: ConnectionLevel) => {
        setBusy("trip");
        const error = await startNotionTrip(level === "ACT" ? "ACT" : "READ", t);
        // Only reached when the trip did not start; otherwise the tab is already leaving.
        if (error) {
            fail(error);
            setBusy(null);
        }
    };

    const changeLevel = async (level: ConnectionLevel) => {
        if (!notion.connected) {
            setWanted(level === "ACT" ? "ACT" : "READ");
            return;
        }
        setBusy("level");
        const response = await setNotionLevel(level, t);
        if (response.success) setConnections(response.success);
        else fail(response.error);
        setBusy(null);
    };

    const disconnect = async () => {
        setBusy("disconnect");
        const response = await disconnectNotion(t);
        setBusy(null);
        if (!response.success) {
            fail(response.error);
            return;
        }
        setConfirming(false);
        setConnections(response.success);
        setWanted("READ");
        toast.success(t("NotionDisconnected"));
    };

    const status = !notion.connected
        ? t("NotionDetail")
        : notion.workspace
          ? t("NotionConnectedTo", { workspace: notion.workspace })
          : t("NotionConnected");

    return (
        <div
            className="flex flex-col gap-4 border-t border-border pt-4"
            data-testid="notion-app"
            data-connected={notion.connected}
        >
            <div className="flex flex-wrap items-center gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent">
                    <FileText size={15} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-text">{t("NotionName")}</p>
                    <p className="break-words text-[13px] leading-snug text-text-2" data-testid="notion-status">
                        {status}
                    </p>
                </div>
                {notion.connected ? (
                    <Button
                        text={t("ConnectionsDisconnect")}
                        mode="ghost"
                        size="small"
                        type="button"
                        disabled={busy !== null}
                        onClick={() => setConfirming(true)}
                        testId="notion-disconnect"
                    />
                ) : (
                    <Button
                        text={t(busy === "trip" ? "NotionConnecting" : "NotionConnect")}
                        mode="primary"
                        size="small"
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void goToNotion(wanted)}
                        testId="notion-connect"
                    />
                )}
            </div>

            {notion.connected && notion.needsReconnect && (
                <div
                    role="alert"
                    data-testid="notion-reconnect-notice"
                    className="flex flex-wrap items-center gap-3 rounded-control border border-danger/30 bg-danger/10 px-3 py-2.5"
                >
                    <p className="min-w-0 flex-1 text-[13px] leading-snug text-text">{t("NotionNeedsReconnect")}</p>
                    <Button
                        text={t(busy === "trip" ? "NotionConnecting" : "ConnectionsReconnect")}
                        mode="primary"
                        size="small"
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void goToNotion(notion.level === "OFF" ? "READ" : notion.level)}
                        testId="notion-reconnect"
                    />
                </div>
            )}

            <ul className="flex flex-col gap-4">
                <SourceRow
                    source="NOTION"
                    level={notion.connected ? notion.level : wanted}
                    options={notion.connected ? CONNECTION_LEVELS : FIRST_TRIP_LEVELS}
                    legend={t("NotionLevelFor")}
                    disabled={busy !== null}
                    onChange={(level) => void changeLevel(level)}
                />
            </ul>

            {!notion.connected && (
                <p className="text-[12.5px] leading-snug text-text-2" data-testid="notion-hint">
                    {t("NotionConnectHint")}
                </p>
            )}

            <Modal isOpen={confirming} onClose={() => setConfirming(false)} labelledBy={confirmTitleId} className="max-w-md">
                <h2 id={confirmTitleId} className="text-[15px] font-semibold tracking-[-0.01em] text-text">
                    {t("NotionDisconnectConfirmTitle")}
                </h2>
                <p className="mt-1.5 text-[12.5px] leading-snug text-text-2">{t("NotionDisconnectConfirmBody")}</p>
                <div className="mt-4 flex justify-end gap-2">
                    <Button text={t("Cancel")} mode="ghost" size="medium" type="button" onClick={() => setConfirming(false)} />
                    <Button
                        text={t("ConnectionsDisconnectConfirm")}
                        mode="danger"
                        size="medium"
                        type="button"
                        disabled={busy === "disconnect"}
                        onClick={() => void disconnect()}
                        testId="notion-disconnect-confirm"
                    />
                </div>
            </Modal>
        </div>
    );
}

type ConnectedAppsProps = {
    /** A line under the block for the page it sits on, e.g. how it relates to that page's switches. */
    note?: string;
};

/**
 * Connected apps: what the assistant may do outside Beyou, and whether it may look on its own.
 *
 * One component for both places it shows (a dialog over the assistant's panel, a block on the
 * Second Brain page under the source switches), reading one store, so a level changed in one
 * is the level shown in the other.
 *
 * The levels are the server's. A level Google has not given permission for answers 409
 * `CONNECTION_CONSENT_NEEDED`, and the block then sends the person to Google with the levels
 * they asked for. The rule lives on the server, so this never guesses from `granted` what is
 * allowed.
 *
 * beFree and Notion are further apps under Google, each drawn only when the server's answer
 * carries it. Under them sit the outside agents that work with this Beyou (`ConnectedAgents`).
 */
export default function ConnectedApps({ note }: ConnectedAppsProps) {
    const { t, i18n } = useTranslation();
    const { connections, connectionsError, home } = useInbox();
    const confirmTitleId = useId();
    const proactiveId = useId();
    // The levels a first connection will ask for, until there is a connection to read them from.
    const [wanted, setWanted] = useState<Levels>(FIRST_CONNECT_LEVELS);
    const [busy, setBusy] = useState<"trip" | "disconnect" | "proactive" | "run" | GoogleSource | null>(null);
    const [confirming, setConfirming] = useState(false);
    const [outcome, setOutcome] = useState<AgentPassOutcome | null>(null);

    useEffect(() => ensureConnections(t), [t]);

    if (!connections) {
        if (!connectionsError) return <Shimmer lines={["w-2/5", "w-full", "w-4/5"]} label={t("ConnectionsTitle")} />;
        return (
            <div role="alert" className="flex flex-col items-start gap-3" data-testid="connections-failed">
                <p className="text-sm text-text-2">{t("ConnectionsLoadFailed")}</p>
                <Button text={t("TryAgain")} mode="tonal" size="small" type="button" onClick={() => void refreshConnections(t)} />
            </div>
        );
    }

    const { google } = connections;
    const befree = connections.befree ?? null;
    const notion = connections.notion ?? null;
    const levels = google.connected ? levelsOf(google.sources) : wanted;
    const proactive = home?.proactive ?? null;
    // A trip to Google is still ahead whenever there is a level it has not been asked for.
    const tripAhead = !google.connected || google.needsReconnect || google.sources.some((s) => s.granted.length < 2);

    if (!connections.available && !google.connected) {
        return (
            <div className="flex flex-col gap-4">
                <p className="text-sm text-text-2" data-testid="connections-unavailable">
                    {t("ConnectionsUnavailable")}
                </p>
                {befree && <BefreeApp befree={befree} />}
                {notion && <NotionApp notion={notion} />}
                <ConnectedAgents formatInstant={formatInstant} />
            </div>
        );
    }

    const fail = (error?: Parameters<typeof getFriendlyErrorMessage>[1]) =>
        toast.error(getFriendlyErrorMessage(t, error));

    const goToGoogle = async (asked: Levels) => {
        setBusy("trip");
        const error = await startGoogleTrip(tripLevels(asked), t);
        // Only reached when the trip did not start; otherwise the tab is already leaving.
        if (error) {
            fail(error);
            setBusy(null);
        }
    };

    const changeLevel = async (source: GoogleSource, level: ConnectionLevel) => {
        if (!google.connected) {
            setWanted((current) => ({ ...current, [source]: level }));
            return;
        }
        setBusy(source);
        const response = await setGoogleSourceLevel(source, level, t);
        if (response.success) {
            setConnections(response.success);
            // Turning the last readable source off also takes the pass away, and back.
            void refreshInbox(t);
        } else if (response.error?.errorKey === "CONNECTION_CONSENT_NEEDED") {
            toast.info(t("ConnectionsConsentNeeded"));
            await goToGoogle({ ...levels, [source]: level });
            return;
        } else {
            fail(response.error);
        }
        setBusy(null);
    };

    const reconnect = () => {
        const current = levelsOf(google.sources);
        const nothingOn = GOOGLE_SOURCES.every((source) => current[source] === "OFF");
        void goToGoogle(nothingOn ? FIRST_CONNECT_LEVELS : current);
    };

    const disconnect = async () => {
        setBusy("disconnect");
        const response = await disconnectGoogle(t);
        setBusy(null);
        if (!response.success) {
            fail(response.error);
            return;
        }
        setConfirming(false);
        setConnections(response.success);
        setWanted(FIRST_CONNECT_LEVELS);
        setOutcome(null);
        toast.success(t("ConnectionsDisconnected"));
        void refreshInbox(t);
    };

    const toggleProactive = async () => {
        if (!proactive) return;
        setBusy("proactive");
        const response = await setAgentProactive(!proactive.enabled, t);
        setBusy(null);
        if (response.success) setHome(response.success);
        else fail(response.error);
    };

    const runNow = async () => {
        setBusy("run");
        setOutcome(null);
        const response = await runAgentPass(t);
        setBusy(null);
        if (!response.success) {
            fail(response.error);
            return;
        }
        setHome(response.success.home);
        setOutcome(response.success.outcome);
        // A note may have come with proposals: the queue has to hear about them.
        if (response.success.outcome === "POSTED") void refreshInbox(t);
    };

    const nothingWanted = GOOGLE_SOURCES.every((source) => wanted[source] === "OFF");

    return (
        <div className="flex flex-col gap-4" data-testid="connected-apps" data-connected={google.connected}>
            <div className="flex flex-wrap items-center gap-3">
                <img src={googleIcon} alt="" aria-hidden="true" className="h-6 w-6 shrink-0" />
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-text">{t("ConnectionsGoogle")}</p>
                    <p className="truncate text-[13px] text-text-2" data-testid="connections-account">
                        {google.connected
                            ? t("ConnectionsConnectedAs", { account: google.account ?? "" })
                            : t("ConnectionsGoogleDetail")}
                    </p>
                </div>
                {google.connected ? (
                    <Button
                        text={t("ConnectionsDisconnect")}
                        mode="ghost"
                        size="small"
                        type="button"
                        disabled={busy !== null}
                        onClick={() => setConfirming(true)}
                        testId="connections-disconnect"
                    />
                ) : (
                    <Button
                        text={t(busy === "trip" ? "ConnectionsConnecting" : "ConnectionsConnect")}
                        mode="primary"
                        size="small"
                        type="button"
                        disabled={busy !== null || nothingWanted}
                        onClick={() => void goToGoogle(wanted)}
                        testId="connections-connect"
                    />
                )}
            </div>

            {google.connected && google.needsReconnect && (
                <div
                    role="alert"
                    data-testid="connections-reconnect-notice"
                    className="flex flex-wrap items-center gap-3 rounded-control border border-danger/30 bg-danger/10 px-3 py-2.5"
                >
                    <p className="min-w-0 flex-1 text-[13px] leading-snug text-text">{t("ConnectionsNeedsReconnect")}</p>
                    <Button
                        text={t(busy === "trip" ? "ConnectionsConnecting" : "ConnectionsReconnect")}
                        mode="primary"
                        size="small"
                        type="button"
                        disabled={busy !== null}
                        onClick={reconnect}
                        testId="connections-reconnect"
                    />
                </div>
            )}

            <ul className="flex flex-col gap-4 border-t border-border pt-4">
                {GOOGLE_SOURCES.map((source) => (
                    <SourceRow
                        key={source}
                        source={source}
                        level={levels[source]}
                        disabled={busy !== null}
                        onChange={(level) => void changeLevel(source, level)}
                    />
                ))}
            </ul>

            {!google.connected && nothingWanted && (
                <p className="text-[13px] text-text-2" data-testid="connections-pick-one">
                    {t("ConnectionsPickOne")}
                </p>
            )}

            {tripAhead && (
                <p
                    className="flex items-start gap-2 text-[12.5px] leading-snug text-text-2"
                    data-testid="connections-google-warning"
                >
                    <TriangleAlert size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-text-3" />
                    {t("ConnectionsGoogleWarning")}
                </p>
            )}

            {proactive && (
                <div className="flex flex-col gap-2 border-t border-border pt-4" data-testid="proactive">
                    <div className="flex items-start gap-3">
                        <Sparkles
                            size={18}
                            aria-hidden="true"
                            className={`mt-0.5 shrink-0 ${proactive.enabled ? "text-accent" : "text-text-3"}`}
                        />
                        <div className="min-w-0 flex-1">
                            <p id={proactiveId} className="text-sm font-semibold text-text">
                                {t("ProactiveTitle")}
                            </p>
                            <p id={`${proactiveId}-detail`} className="mt-0.5 text-[13px] leading-snug text-text-2">
                                {t(proactive.available ? "ProactiveDetail" : "ProactiveUnavailable")}
                            </p>
                        </div>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={proactive.enabled}
                            aria-labelledby={proactiveId}
                            aria-describedby={`${proactiveId}-detail`}
                            // Off is always allowed: a pass left on must not be stuck on because
                            // Google went away.
                            disabled={busy !== null || (!proactive.available && !proactive.enabled)}
                            onClick={() => void toggleProactive()}
                            data-testid="proactive-switch"
                            className={`flex h-[26px] w-11 shrink-0 items-center rounded-full p-[3px] transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60 ${
                                proactive.enabled ? "justify-end bg-accent" : "justify-start bg-border"
                            }`}
                        >
                            <span
                                aria-hidden="true"
                                className={`h-5 w-5 rounded-full shadow-sm ${proactive.enabled ? "bg-on-accent" : "bg-text-3"}`}
                            />
                        </button>
                    </div>

                    {proactive.enabled && proactive.available && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pl-[30px]">
                            <Button
                                text={t("ProactiveRunNow")}
                                mode="tonal"
                                size="small"
                                type="button"
                                disabled={busy !== null}
                                onClick={() => void runNow()}
                                testId="proactive-run"
                            />
                            <span className="text-[12.5px] text-text-3" data-testid="proactive-last-run">
                                {proactive.lastRunAt
                                    ? t("ProactiveLastRun", { when: formatInstant(proactive.lastRunAt, i18n.language) })
                                    : t("ProactiveNeverRan")}
                            </span>
                        </div>
                    )}
                    {busy === "run" && (
                        <p role="status" className="pl-[30px] text-[13px] text-text-2">
                            {t("ProactiveRunning")}
                        </p>
                    )}
                    {outcome && busy !== "run" && (
                        <p role="status" className="pl-[30px] text-[13px] text-text-2" data-testid="proactive-outcome" data-outcome={outcome}>
                            {t(`ProactiveOutcome${outcome}`)}
                        </p>
                    )}
                </div>
            )}

            {befree && <BefreeApp befree={befree} />}
            {notion && <NotionApp notion={notion} />}
            <ConnectedAgents formatInstant={formatInstant} />

            <AiPrivacyNotice
                messageKey={connectionsPrivacyNoticeKey(Boolean(befree?.connected), Boolean(notion?.connected))}
                testId="connections-privacy-notice"
                className="border-t border-border pt-4"
            />

            {note && <p className="text-[12.5px] leading-snug text-text-3">{note}</p>}

            <Modal isOpen={confirming} onClose={() => setConfirming(false)} labelledBy={confirmTitleId} className="max-w-md">
                <h2 id={confirmTitleId} className="text-[15px] font-semibold tracking-[-0.01em] text-text">
                    {t("ConnectionsDisconnectConfirmTitle")}
                </h2>
                <p className="mt-1.5 text-[12.5px] leading-snug text-text-2">{t("ConnectionsDisconnectConfirmBody")}</p>
                <div className="mt-4 flex justify-end gap-2">
                    <Button text={t("Cancel")} mode="ghost" size="medium" type="button" onClick={() => setConfirming(false)} />
                    <Button
                        text={t("ConnectionsDisconnectConfirm")}
                        mode="danger"
                        size="medium"
                        type="button"
                        disabled={busy === "disconnect"}
                        onClick={() => void disconnect()}
                        testId="connections-disconnect-confirm"
                    />
                </div>
            </Modal>
        </div>
    );
}
