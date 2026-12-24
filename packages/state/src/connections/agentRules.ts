import type { ConnectedAgent } from '@beyou/types/connections/connections';

/** The i18n key that says how far an outside agent was let in. One sentence for both clients. */
export function agentAccessKey(agent: Pick<ConnectedAgent, 'write' | 'outsideApps'>): string {
  return `Agents${agent.write ? 'Write' : 'Read'}${agent.outsideApps ? 'Outside' : ''}`;
}
