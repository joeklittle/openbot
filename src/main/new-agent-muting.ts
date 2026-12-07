import { isDynamicRecord } from "@openbot/contracts/runtime-values";

/**
 * Every agent created after OpenBot starts begins muted for the owner (notification level "nothing",
 * the sidebar's Mute): no unread badge and no notification until the owner unmutes it. The owner
 * reads one agent and lets the others talk among themselves (decision of 2026-12-06).
 *
 * An agent is new when an event names an id that was not an agent at startup and is one now. Every
 * creation path (create, profile create, duplicate, import, agent tools) shows up this way before the
 * agent can finish a turn, so the level is in place before its first notification. An agent that
 * already has a level of its own, such as one imported with its old level, keeps it.
 */
export interface NewAgentMutingOptions {
  readonly knownAgentIds: Iterable<string>;
  readonly agentExists: (agentId: string) => boolean;
  readonly hasLevel: (agentId: string) => boolean;
  readonly mute: (agentId: string) => void;
}

export function createNewAgentMuting(options: NewAgentMutingOptions): (agentIds: Iterable<string>) => void {
  const known = new Set(options.knownAgentIds);
  return (agentIds) => {
    for (const agentId of agentIds) {
      if (known.has(agentId) || !options.agentExists(agentId)) continue;
      known.add(agentId);
      if (!options.hasLevel(agentId)) options.mute(agentId);
    }
  };
}

/** The agent ids an agent event names: the whole roster for agents-changed, else its agentId. */
export function agentEventAgentIds(event: unknown): string[] {
  if (!isDynamicRecord(event)) return [];
  if (event.type === "agents-changed" && Array.isArray(event.agents)) {
    return event.agents.flatMap((agent) => (isDynamicRecord(agent) && typeof agent.id === "string" ? [agent.id] : []));
  }
  return typeof event.agentId === "string" ? [event.agentId] : [];
}
