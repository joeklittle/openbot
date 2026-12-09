import type { AccountUsage, AgentSummary } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentProvider } from "../agent-client";
import type { AgentStore } from "../agent-store";
import { type BackupCandidate, backupOrderMode, planStanding, rankBackups } from "./backup-order";
import { UsageLimitGate } from "./usage-limit-gate";

// Soonest-reset-first: among spare plans, the one whose unused room expires first takes the move.
const DAY = 86_400;
const now = () => Math.floor(Date.now() / 1_000);

function plan(windows: { used: number; mins: number; resetsIn: number | null }[]): AccountUsage {
  const [primary, secondary, tertiary] = windows.map((window) => ({
    usedPercent: window.used,
    windowDurationMins: window.mins,
    resetsAt: window.resetsIn === null ? null : now() + window.resetsIn,
  }));
  return { limits: [{ id: "plan", primary: primary ?? null, secondary: secondary ?? null, tertiary }] };
}

describe("a plan's standing", () => {
  it("takes room from the fullest window and expiry from the longest", () => {
    const usage = plan([
      { used: 80, mins: 300, resetsIn: 3_600 },
      { used: 40, mins: 10_080, resetsIn: 2 * DAY },
    ]);
    expect(planStanding(usage, null)).toEqual({ roomPercent: 20, expiresAt: now() + 2 * DAY });
  });

  it("counts a window past its reset as empty", () => {
    const usage = plan([
      { used: 99, mins: 300, resetsIn: -60 },
      { used: 30, mins: 43_200, resetsIn: 9 * DAY },
    ]);
    expect(planStanding(usage, null)?.roomPercent).toBe(70);
  });

  it("has no standing without a reading, or from a failed one", () => {
    expect(planStanding(null, null)).toBeNull();
    expect(
      planStanding({ limits: [{ id: "plan", primary: null, secondary: null, readFailed: true }] }, null),
    ).toBeNull();
  });

  it("has no expiry when the longest window gives no reset time", () => {
    expect(planStanding(plan([{ used: 10, mins: 43_200, resetsIn: null }]), null)?.expiresAt).toBeNull();
  });
});

describe("ranking ready backups", () => {
  const spare = (choice: string, roomPercent: number, expiresInDays: number): BackupCandidate<string> => ({
    choice,
    fixed: false,
    standing: { roomPercent, expiresAt: now() + expiresInDays * DAY },
  });

  it("puts the spare plan that resets first ahead of one listed above it", () => {
    expect(rankBackups([spare("mistral", 74, 23), spare("commandcode", 50, 2)])).toEqual(["commandcode", "mistral"]);
  });

  it("keeps someone's own model, and a plan with no reading, in their listed places", () => {
    const own: BackupCandidate<string> = {
      choice: "opencode",
      fixed: true,
      standing: { roomPercent: 90, expiresAt: now() },
    };
    const unread: BackupCandidate<string> = { choice: "cline", fixed: false, standing: null };
    expect(rankBackups([own, spare("mistral", 74, 23), unread, spare("commandcode", 50, 2)])).toEqual([
      "opencode",
      "commandcode",
      "cline",
      "mistral",
    ]);
  });

  it("puts a nearly used-up plan after the ones with room, however soon it resets", () => {
    expect(rankBackups([spare("commandcode", 5, 1), spare("mistral", 74, 23)])).toEqual(["mistral", "commandcode"]);
  });

  it("keeps the listed order between plans that reset together", () => {
    const expiresAt = now() + 3 * DAY;
    const same = (choice: string): BackupCandidate<string> => ({
      choice,
      fixed: false,
      standing: { roomPercent: 50, expiresAt },
    });
    expect(rankBackups([same("a"), same("b"), same("c")])).toEqual(["a", "b", "c"]);
  });

  it("can be turned off", () => {
    expect(backupOrderMode({})).toBe("soonest-reset");
    expect(backupOrderMode({ OPENBOT_BACKUP_ORDER: " Listed " })).toBe("listed");
  });
});

describe("reading backup plans when a model hits its limit", () => {
  const gates: UsageLimitGate[] = [];
  const saved = process.env.OPENBOT_BACKUP_ORDER;
  afterEach(async () => {
    for (const gate of gates.splice(0)) await Effect.runPromise(gate.dispose());
    if (saved === undefined) delete process.env.OPENBOT_BACKUP_ORDER;
    else process.env.OPENBOT_BACKUP_ORDER = saved;
  });

  function stands<T>(value: Partial<T>): value is T {
    return value !== null;
  }

  const backups = [
    { provider: "commandcode" as const, model: "commandcode/deepseek/deepseek-v4.1-flash" },
    { provider: "mistral" as const, model: "devstral-2" },
    { provider: "deepseek" as const, model: "deepseek-v4.1-flash" },
  ];

  function setup() {
    const reads: AgentProvider[] = [];
    const seenAtHold: (AccountUsage | null)[] = [];
    const agent: Partial<AgentSummary> = {
      id: "a",
      provider: "opencode",
      model: "opencode-go/deepseek-v4.1-flash",
      backupModels: { automatic: true, order: backups },
    };
    if (!stands<AgentSummary>(agent)) throw new Error("unreachable");
    const store: Partial<AgentStore> = { list: () => [agent] };
    if (!stands<AgentStore>(store)) throw new Error("unreachable");
    const gate: UsageLimitGate = new UsageLimitGate({
      store,
      hooks: {
        emit: () => {},
        emitRuntimeSnapshot: () => {},
        scheduleDrain: () => {},
        waits: () => true,
        signInCoversAccount: () => false,
        readsUsage: () => true,
        offeredNoMore: () => {},
        readUsage: (provider) =>
          Effect.sync(() => {
            reads.push(provider);
            return plan([{ used: 20, mins: 10_080, resetsIn: 2 * DAY }]);
          }),
        held: () =>
          Effect.sync(() => {
            for (const choice of backups) seenAtHold.push(gate.planReading({ ...choice, accountId: null }));
          }),
        released: () => Effect.void,
      },
    });
    gates.push(gate);
    return { gate, reads, seenAtHold };
  }

  it("reads the readable backups before the agents move", async () => {
    const { gate, reads, seenAtHold } = setup();
    await Effect.runPromise(gate.reached("a", now() + DAY));
    expect([...reads].sort()).toEqual(["commandcode", "mistral"]);
    expect(seenAtHold.map((usage) => usage !== null)).toEqual([true, true, false]);
  });

  it("reads nothing when the listed order is chosen", async () => {
    process.env.OPENBOT_BACKUP_ORDER = "listed";
    const { gate, reads } = setup();
    await Effect.runPromise(gate.reached("a", now() + DAY));
    expect(reads).toEqual([]);
  });
});
