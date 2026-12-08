// @vitest-environment node

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { AgentUsage } from "../database/agent-usage";
import { DatabaseCore } from "../database/database-core";
import { databaseRows, requiredStringColumn } from "../database/database-rows";
import { collectProviderUsage } from "./usage-collection";

// Antigravity and OpenCode counted reasoning tokens as output; Grok, generic ACP and the other ACP
// agents dropped them. Every branch now counts them as output when they are outside outputTokens.
describe("reasoning tokens in ACP usage", () => {
  const roots: string[] = [];
  const cores: DatabaseCore[] = [];
  afterEach(async () => {
    for (const core of cores.splice(0)) core.close();
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
  });

  async function outputOf(provider: "acp" | "mistral" | "opencode", usage: Record<string, number>) {
    const root = await mkdtemp(join(tmpdir(), "openbot-usage-thoughts-"));
    roots.push(root);
    const core = new DatabaseCore({ userDataPath: root });
    await Effect.runPromise(core.initialize());
    cores.push(core);
    collectProviderUsage(
      new AgentUsage(core),
      { id: "agent-1", model: `${provider}/model` },
      { id: "session-1", provider, createdAt: new Date(Date.now() + 60_000).toISOString() },
      "openbot/usage",
      { threadId: "thread-1", turnId: "turn-1", promptId: "prompt-1", usage },
    );
    const rows = databaseRows(core.connection.prepare("SELECT tokens_json FROM agent_usage_records").all());
    expect(rows).toHaveLength(1);
    const [row] = rows;
    if (!row) throw new Error("No usage was recorded.");
    return JSON.parse(requiredStringColumn(row, "tokens_json")).output;
  }

  const separate = { inputTokens: 1_000, cachedReadTokens: 600, outputTokens: 200, thoughtTokens: 300 };

  it.each(["acp", "mistral"] as const)("adds %s thoughts the total counts apart from output", async (provider) => {
    expect(await outputOf(provider, { ...separate, totalTokens: 1_500 })).toBe(500);
  });

  it.each(["acp", "mistral"] as const)("does not add %s thoughts already inside output", async (provider) => {
    expect(await outputOf(provider, { ...separate, outputTokens: 500, totalTokens: 1_500 })).toBe(500);
  });

  it("keeps outputTokens when the agent gives no total", async () => {
    expect(await outputOf("acp", separate)).toBe(200);
  });

  it("still adds OpenCode thoughts as before", async () => {
    expect(await outputOf("opencode", { inputTokens: 400, outputTokens: 200, thoughtTokens: 300 })).toBe(500);
  });
});
