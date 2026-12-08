// @vitest-environment node

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { AgentUsage } from "../database/agent-usage";
import { DatabaseCore } from "../database/database-core";
import { databaseRows } from "../database/database-rows";
import { collectProviderUsage } from "./usage-collection";

// The ACP client attaches the turn's latest `usage_update` cost to every `openbot/usage` report of
// that turn. ACP defines that cost as the cumulative cost of the session, and the collector keeps it
// in a per-session cost checkpoint, so a repeated value adds nothing and the turn is not counted
// twice. Keying the cost counter by turn would break this: a new counter has no known start, so the
// cost of every turn after the first would be lost. Keep the counter per session.
describe("cumulative session cost from ACP providers", () => {
  const roots: string[] = [];
  const cores: DatabaseCore[] = [];
  afterEach(async () => {
    for (const core of cores.splice(0)) core.close();
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
  });

  async function openUsage() {
    const root = await mkdtemp(join(tmpdir(), "openbot-usage-cost-"));
    roots.push(root);
    const core = new DatabaseCore({ userDataPath: root });
    await Effect.runPromise(core.initialize());
    cores.push(core);
    return { core, usage: new AgentUsage(core) };
  }

  function recordedCosts(core: DatabaseCore): number[] {
    return databaseRows(
      core.connection.prepare("SELECT estimated_cost_usd AS cost FROM agent_usage_records ORDER BY rowid").all(),
    ).map((row) => Number(row.cost));
  }

  it.each([
    ["opencode", "opencode/claude-sonnet-5"],
    ["acp", "my-agent/default"],
  ] as const)("counts the same %s session cost once however often a turn reports it", async (provider, model) => {
    const { core, usage } = await openUsage();
    const agent = { id: "agent-1", model };
    const session = { id: "session-1", provider, createdAt: new Date().toISOString() };
    const report = (turnId: string, promptId: string, output: number, cost: number) =>
      collectProviderUsage(usage, agent, session, "openbot/usage", {
        threadId: "thread-1",
        turnId,
        promptId,
        usage: { inputTokens: 1_000, outputTokens: output, totalTokens: 1_000 + output },
        cost,
      });

    report("turn-1", "prompt-1", 40, 0.1);
    report("turn-1", "prompt-2", 30, 0.1);
    report("turn-1", "prompt-3", 20, 0.1);
    report("turn-2", "prompt-4", 50, 0.25);

    const costs = recordedCosts(core);
    expect(costs.reduce((total, value) => total + value, 0)).toBeCloseTo(0.25, 10);
    expect(costs[0]).toBeCloseTo(0.1, 10);
    expect(costs.at(-1)).toBeCloseTo(0.15, 10);
  });
});
