import { describe, expect, it } from "vitest";
import { agentEventAgentIds, createNewAgentMuting } from "./new-agent-muting";

function setup(startup: string[], levels: Record<string, string> = {}) {
  const agents = new Set(startup);
  const muted: string[] = [];
  const seen = createNewAgentMuting({
    knownAgentIds: startup,
    agentExists: (agentId) => agents.has(agentId),
    hasLevel: (agentId) => agentId in levels,
    mute: (agentId) => muted.push(agentId),
  });
  return { agents, muted, seen };
}

describe("createNewAgentMuting", () => {
  it("leaves the agents that existed at startup alone", () => {
    const { muted, seen } = setup(["agent-a", "agent-b"]);
    seen(["agent-a", "agent-b"]);
    expect(muted).toEqual([]);
  });

  it("mutes an agent created after startup once", () => {
    const { agents, muted, seen } = setup(["agent-a"]);
    agents.add("agent-new");
    seen(["agent-a", "agent-new"]);
    seen(["agent-new"]);
    expect(muted).toEqual(["agent-new"]);
  });

  it("keeps a level the new agent already has", () => {
    const { agents, muted, seen } = setup(["agent-a"], { "agent-imported": "all" });
    agents.add("agent-imported");
    seen(["agent-imported"]);
    expect(muted).toEqual([]);
  });

  it("ignores an id that is not an agent, and mutes it if it becomes one", () => {
    const { agents, muted, seen } = setup(["agent-a"]);
    seen(["agent-gone"]);
    expect(muted).toEqual([]);
    agents.add("agent-gone");
    seen(["agent-gone"]);
    expect(muted).toEqual(["agent-gone"]);
  });
});

describe("agentEventAgentIds", () => {
  it("reads the roster of agents-changed", () => {
    expect(agentEventAgentIds({ type: "agents-changed", agents: [{ id: "agent-a" }, { id: "agent-b" }] })).toEqual([
      "agent-a",
      "agent-b",
    ]);
  });

  it("reads the agentId of other events", () => {
    expect(agentEventAgentIds({ type: "turn-started", agentId: "agent-a", turnId: "t" })).toEqual(["agent-a"]);
  });

  it("returns nothing for events without an agent", () => {
    expect(agentEventAgentIds({ type: "status" })).toEqual([]);
    expect(agentEventAgentIds(null)).toEqual([]);
  });
});
