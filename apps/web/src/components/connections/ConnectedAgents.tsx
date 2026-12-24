import { useCallback, useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { Bot, Copy } from "lucide-react";
import { disconnectAgent, getConnectedAgents } from "@beyou/api/connections/agentsApi";
import { getFriendlyErrorMessage } from "@beyou/api/apiError";
import { agentAccessKey } from "@beyou/state/connections/agentRules";
import type { ConnectedAgent, ConnectedAgents as Agents } from "@beyou/types/connections/connections";
import Button from "../Button";
import Modal from "../modals/Modal";

type ConnectedAgentsProps = { formatInstant: (iso: string, language: string) => string };

/**
 * The other direction of Connected apps: apps the person already uses that work with their Beyou
 * from outside, over MCP.
 *
 * Connecting starts in that app, with the address shown here, so this block has no connect
 * button. It reads its own list on every mount and shares no store: an agent is let in on a page
 * outside the shell, and the list is wanted fresh when the person comes back to look.
 */
export default function ConnectedAgents({ formatInstant }: ConnectedAgentsProps) {
    const { t, i18n } = useTranslation();
    const confirmTitleId = useId();
    const [state, setState] = useState<Agents | null>(null);
    const [failed, setFailed] = useState(false);
    const [leaving, setLeaving] = useState<ConnectedAgent | null>(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const response = await getConnectedAgents(t);
        if (response.success) setState(response.success);
        setFailed(!response.success);
    }, [t]);

    useEffect(() => void load(), [load]);

    const copy = async () => {
        if (!state) return;
        try {
            await navigator.clipboard.writeText(state.address);
            toast.success(t("AgentsCopied"));
        } catch {
            toast.error(t("AgentsCopyFailed"));
        }
    };

    const disconnect = async () => {
        if (!leaving) return;
        setBusy(true);
        const response = await disconnectAgent(leaving.id, t);
        setBusy(false);
        setLeaving(null);
        if (response.success) {
            setState(response.success);
            toast.success(t("AgentsDisconnected", { app: leaving.app }));
            return;
        }
        toast.error(getFriendlyErrorMessage(t, response.error));
        void load();
    };

    return (
        <div className="flex flex-col gap-4 border-t border-border pt-4" data-testid="connected-agents">
            <div className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent">
                    <Bot size={15} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-text">{t("AgentsTitle")}</p>
                    <p className="text-[13px] leading-snug text-text-2">{t("AgentsDetail")}</p>
                </div>
            </div>

            {failed && !state && (
                <div className="flex flex-wrap items-center gap-3" data-testid="agents-failed">
                    <p className="text-[13px] text-text-2">{t("AgentsLoadFailed")}</p>
                    <Button text={t("TryAgain")} mode="tonal" size="small" type="button" onClick={() => void load()} />
                </div>
            )}

            {state && (
                <div className="flex items-center gap-2">
                    <input
                        readOnly
                        value={state.address}
                        aria-label={t("AgentsAddress")}
                        onFocus={(event) => event.target.select()}
                        data-testid="agents-address"
                        className="h-9 min-w-0 flex-1 rounded-control border border-border bg-bg px-3 text-[13px] text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    />
                    <Button
                        text={t("AgentsCopy")}
                        icon={<Copy size={14} />}
                        mode="tonal"
                        size="small"
                        type="button"
                        onClick={() => void copy()}
                        testId="agents-copy"
                    />
                </div>
            )}

            {state && state.agents.length > 0 && (
                <ul className="flex flex-col gap-3">
                    {state.agents.map((agent) => (
                        <li key={agent.id} className="flex items-center gap-3" data-testid="agent-row" data-app={agent.app}>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-text">{agent.app}</p>
                                <p className="text-[13px] leading-snug text-text-2" data-testid="agent-access">
                                    {t(agentAccessKey(agent))}
                                </p>
                                <p className="text-[12.5px] text-text-3">
                                    {agent.lastUsedAt
                                        ? t("AgentsLastUsed", { when: formatInstant(agent.lastUsedAt, i18n.language) })
                                        : t("AgentsNeverUsed")}
                                </p>
                            </div>
                            <button
                                type="button"
                                aria-label={t("AgentsDisconnectLabel", { app: agent.app })}
                                onClick={() => setLeaving(agent)}
                                data-testid="agent-disconnect"
                                className="h-9 shrink-0 rounded-control px-4 text-sm font-semibold text-text-2 transition-colors duration-200 hover:bg-surface-2 hover:text-text"
                            >
                                {t("ConnectionsDisconnect")}
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            <Modal isOpen={leaving !== null} onClose={() => setLeaving(null)} labelledBy={confirmTitleId} className="max-w-md">
                <h2 id={confirmTitleId} className="break-words text-[15px] font-semibold tracking-[-0.01em] text-text">
                    {t("AgentsDisconnectConfirmTitle", { app: leaving?.app ?? "" })}
                </h2>
                <p className="mt-1.5 text-[12.5px] leading-snug text-text-2">{t("AgentsDisconnectConfirmBody")}</p>
                <div className="mt-4 flex justify-end gap-2">
                    <Button text={t("Cancel")} mode="ghost" size="medium" type="button" onClick={() => setLeaving(null)} />
                    <Button
                        text={t("ConnectionsDisconnectConfirm")}
                        mode="danger"
                        size="medium"
                        type="button"
                        disabled={busy}
                        onClick={() => void disconnect()}
                        testId="agent-disconnect-confirm"
                    />
                </div>
            </Modal>
        </div>
    );
}
