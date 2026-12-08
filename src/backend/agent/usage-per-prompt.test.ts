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

// Mistral (Vibe) and Command Code report each ACP prompt's own usage, and the ACP client tags each
// report with a fresh promptId. They shared one running-total counter per session, so a prompt was
// counted only by how much it exceeded the largest earlier prompt. Pi and Muse send running session
// totals without a promptId and keep the per-session counter.
describe("usage counters for the other ACP agents", () => {
  const roots: string[] = [];
  const cores: DatabaseCore[] = [];
  afterEach(async () => {
    for (const core of cores.splice(0)) core.close();
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
  });

  type Report = { promptId?: string; usage: Partial<Record<UsageField, number>> };
  type UsageField = "inputTokens" | "cachedReadTokens" | "cachedWriteTokens" | "outputTokens" | "totalTokens";

  async function recorded(provider: "mistral" | "commandcode" | "pi", reports: Report[]) {
    const root = await mkdtemp(join(tmpdir(), "openbot-usage-per-prompt-"));
    roots.push(root);
    const core = new DatabaseCore({ userDataPath: root });
    await Effect.runPromise(core.initialize());
    cores.push(core);
    const usage = new AgentUsage(core);
    for (const report of reports)
      collectProviderUsage(
        usage,
        { id: "agent-1", model: `${provider}/model` },
        { id: "session-1", provider, createdAt: new Date(Date.now() + 60_000).toISOString() },
        "openbot/usage",
        { threadId: "thread-1", turnId: "turn-1", ...report },
      );
    return databaseRows(
      core.connection.prepare("SELECT tokens_json FROM agent_usage_records ORDER BY rowid").all(),
    ).map((row) => JSON.parse(requiredStringColumn(row, "tokens_json")));
  }

  // Two consecutive Vibe prompts from one session, as its own journal records them.
  const first = { inputTokens: 27_596, cachedReadTokens: 22_784, outputTokens: 302, totalTokens: 27_898 };
  const second = { inputTokens: 31_387, cachedReadTokens: 27_520, outputTokens: 489, totalTokens: 31_876 };
  const smaller = { inputTokens: 32_207, cachedReadTokens: 31_872, outputTokens: 128, totalTokens: 32_335 };

  it.each(["mistral", "commandcode"] as const)("counts every %s prompt in full", async (provider) => {
    const rows = await recorded(provider, [
      { promptId: "prompt-1", usage: first },
      { promptId: "prompt-2", usage: second },
      { promptId: "prompt-3", usage: smaller },
    ]);
    expect(rows.map((row) => [row.uncachedInput, row.cachedInput, row.output])).toEqual([
      [4_812, 22_784, 302],
      [3_867, 27_520, 489],
      [335, 31_872, 128],
    ]);
  });

  it("records a repeated report of one prompt once", async () => {
    const rows = await recorded("mistral", [
      { promptId: "prompt-1", usage: first },
      { promptId: "prompt-1", usage: first },
    ]);
    expect(rows).toHaveLength(1);
  });

  it("still counts only the growth of Pi's running session totals", async () => {
    const rows = await recorded("pi", [
      { usage: { inputTokens: 1_000, cachedReadTokens: 400, cachedWriteTokens: 0, outputTokens: 100 } },
      { usage: { inputTokens: 1_500, cachedReadTokens: 700, cachedWriteTokens: 0, outputTokens: 160 } },
    ]);
    expect(rows.map((row) => [row.uncachedInput, row.cachedInput, row.output])).toEqual([
      [600, 400, 100],
      [200, 300, 60],
    ]);
  });
});
