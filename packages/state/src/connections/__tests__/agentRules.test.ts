import { describe, expect, it } from 'vitest';
import { agentAccessKey } from '../agentRules';

describe('agentAccessKey', () => {
  it('has a sentence for each of the four ways an agent can be let in', () => {
    expect(agentAccessKey({ write: false, outsideApps: false })).toBe('AgentsRead');
    expect(agentAccessKey({ write: true, outsideApps: false })).toBe('AgentsWrite');
    expect(agentAccessKey({ write: false, outsideApps: true })).toBe('AgentsReadOutside');
    expect(agentAccessKey({ write: true, outsideApps: true })).toBe('AgentsWriteOutside');
  });
});
