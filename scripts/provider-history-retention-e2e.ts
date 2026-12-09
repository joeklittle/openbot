import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { AgentProviderId, AgentSummary } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import { runCauseEffect } from "../src/backend/effect-boundary";
import { OpenBotDatabase } from "../src/backend/openbot-database";
import { dropRetiredProviderHistory } from "../src/backend/provider-history-import";

const OUT = resolve(import.meta.dirname, "../.openbot-build/provider-history-retention-e2e");
const NOW = new Date("2026-12-08T00:00:00.000Z");
const OLD = "2026-11-20T10:00:00.000Z";
const LATER = "2026-11-20T10:05:00.000Z";
const RECENT = "2026-12-07T10:00:00.000Z";

interface SessionCase {
  name: string;
  provider: AgentProviderId;
  items: number;
  retired: string;
  imported: string;
  state: "active" | "inactive";
  importState: "active" | "complete";
  turnUpdated?: string;
  expectedLeft: number;
}

const SESSIONS: SessionCase[] = [
  {
    name: "retired-acp",
    provider: "opencode",
    items: 300,
    retired: OLD,
    imported: LATER,
    state: "inactive",
    importState: "complete",
    expectedLeft: 0,
  },
  {
    name: "active-acp",
    provider: "opencode",
    items: 3,
    retired: OLD,
    imported: LATER,
    state: "active",
    importState: "complete",
    expectedLeft: 3,
  },
  {
    name: "recently-retired-acp",
    provider: "mistral",
    items: 3,
    retired: RECENT,
    imported: RECENT,
    state: "inactive",
    importState: "complete",
    expectedLeft: 3,
  },
  {
    name: "retired-codex",
    provider: "codex",
    items: 3,
    retired: OLD,
    imported: LATER,
    state: "inactive",
    importState: "complete",
    expectedLeft: 3,
  },
  {
    name: "imported-before-retired-acp",
    provider: "opencode",
    items: 3,
    retired: LATER,
    imported: OLD,
    state: "inactive",
    importState: "complete",
    expectedLeft: 3,
  },
  {
    name: "import-not-complete-acp",
    provider: "openrouter",
    items: 3,
    retired: OLD,
    imported: LATER,
    state: "inactive",
    importState: "active",
    expectedLeft: 3,
  },
  {
    name: "recent-turn-acp",
    provider: "opencode",
    items: 3,
    retired: OLD,
    imported: LATER,
    state: "inactive",
    importState: "complete",
    turnUpdated: RECENT,
    expectedLeft: 3,
  },
];

interface CaseReport {
  name: string;
  stagedBefore: number;
  stagedAfter: number;
  expectedLeft: number;
  turnsKept: boolean;
  importKept: boolean;
  passed: boolean;
}

const report: {
  cases: CaseReport[];
  firstRun?: { rows: number; batches: number };
  secondRun?: { rows: number; batches: number };
  passed: boolean;
  error?: string;
} = { cases: [], passed: false };

function agent(): AgentSummary {
  return {
    id: "retention",
    provider: "opencode",
    name: "Retention",
    title: "Retention check",
    description: "",
    notifications: false,
    model: "model",
    reasoningEffort: "medium",
    threadId: "openbot-thread-retention",
    workspacePath: tmpdir(),
    preview: "",
    updatedAt: OLD,
    avatarSeed: "retention",
    avatarHue: null,
    avatarUrl: null,
  };
}

function staged(database: OpenBotDatabase, sessionId: string): number {
  const row = database.connection
    .prepare("SELECT count(*) AS n FROM provider_history_staging WHERE session_id = ?")
    .get(sessionId);
  return Number(row?.n ?? 0);
}

function seed(database: OpenBotDatabase, threadId: string, session: SessionCase): string {
  const externalSessionId = `${session.name}-external`;
  const bound = database.bindProviderSession({
    threadId,
    provider: session.provider,
    externalSessionId,
    model: "model",
    effort: "medium",
  });
  database.ensureProviderHistoryImport({
    sessionId: bound.id,
    threadId,
    provider: session.provider,
    externalSessionId,
  });
  database.stageProviderHistoryFragment({
    sessionId: bound.id,
    fragment: {
      turnId: "turn-1",
      status: "completed",
      complete: true,
      items: Array.from({ length: session.items }, (_, index) => ({
        id: `${session.name}-${index}`,
        type: "agentMessage",
        text: `item ${index}`,
      })),
    },
  });
  const db = database.connection;
  db.prepare("UPDATE projection_provider_sessions SET state = ?, updated_at = ? WHERE id = ?").run(
    session.state,
    session.retired,
    bound.id,
  );
  db.prepare("UPDATE provider_history_imports SET state = ?, updated_at = ? WHERE session_id = ?").run(
    session.importState,
    session.imported,
    bound.id,
  );
  db.prepare("UPDATE provider_history_turns SET updated_at = ? WHERE session_id = ?").run(
    session.turnUpdated ?? session.retired,
    bound.id,
  );
  return bound.id;
}

async function main(): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "openbot-retention-e2e-"));
  try {
    const database = new OpenBotDatabase(root);
    await runCauseEffect(database.initialize());
    const owner = agent();
    database.replaceAgents("retention-e2e", [owner], "agents.imported");
    const threadId = owner.threadId ?? "";
    const ids = SESSIONS.map((session) => seed(database, threadId, session));
    const before = ids.map((id) => staged(database, id));
    const first = await Effect.runPromise(dropRetiredProviderHistory(database, NOW));
    const second = await Effect.runPromise(dropRetiredProviderHistory(database, NOW));
    report.firstRun = { rows: first.rows, batches: first.batches };
    report.secondRun = { rows: second.rows, batches: second.batches };
    SESSIONS.forEach((session, index) => {
      const id = ids[index] ?? "";
      const stagedAfter = staged(database, id);
      const turnsKept = database.stagedProviderHistoryTurns(id).length === 1;
      const importKept = database.providerHistoryImport(id)?.state === session.importState;
      report.cases.push({
        name: session.name,
        stagedBefore: before[index] ?? 0,
        stagedAfter,
        expectedLeft: session.expectedLeft,
        turnsKept,
        importKept,
        passed: stagedAfter === session.expectedLeft && turnsKept && importKept,
      });
    });
    database.close();
    report.passed =
      report.cases.every((entry) => entry.passed) &&
      first.rows === 300 &&
      first.batches === 2 &&
      second.rows === 0 &&
      second.batches === 0;
  } finally {
    await rm(root, { recursive: true, force: true }).catch(() => undefined);
  }
}

try {
  await main();
} catch (error) {
  report.error = error instanceof Error ? error.message : String(error);
}
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
if (report.error)
  process.stdout.write(`${report.error}
`);
process.stdout.write(`${report.passed ? "PASS" : "FAIL"} ${join(OUT, "report.json")}
`);
process.exit(report.passed ? 0 : 1);
