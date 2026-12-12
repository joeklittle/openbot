import type { AccountUsage, AgentSummary } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentProvider } from "../agent-client";
import type { AgentStore } from "../agent-store";
import { planRoomPercent } from "./model-recovery";
import { UsageLimitGate, UsageReadFailed } from "./usage-limit-gate";

// The room check before a turn: a plan window at or above the mark (97% by default) marks the model
// limited, the way a real usage limit does, so the fleet moves to backups without calling a full plan.
interface FakeAgent {
  id: string;
  provider: AgentProvider;
  model: string;
}

const HOUR = 3_600;
const future = () => Math.ceil(Date.now() / 1_000) + 20 * HOUR;

function weekly(usedPercent: number, resetsAt: number | null = future()): AccountUsage {
  return {
    limits: [
      {
        id: "plan",
        primary: { usedPercent: 10, windowDurationMins: 300, resetsAt: future() },
        secondary: { usedPercent, windowDurationMins: 10_080, resetsAt },
      },
    ],
  };
}

const gates: UsageLimitGate[] = [];

afterEach(async () => {
  for (const gate of gates.splice(0)) await Effect.runPromise(gate.dispose());
});

function stands<T>(value: Partial<T>): value is T {
  return value !== null;
}

function setup(fakes: FakeAgent[], read: () => AccountUsage | null | "fail", delayMs = 0) {
  const calls: { reads: number; held: string[][] } = { reads: 0, held: [] };
  const agents = fakes.map((fake) => {
    const agent: Partial<AgentSummary> = fake;
    if (!stands<AgentSummary>(agent)) throw new Error("unreachable");
    return agent;
  });
  const store: Partial<AgentStore> = { list: () => agents };
  if (!stands<AgentStore>(store)) throw new Error("unreachable");
  const gate = new UsageLimitGate({
    store,
    hooks: {
      emit: () => {},
      emitRuntimeSnapshot: () => {},
      scheduleDrain: () => {},
      waits: () => true,
      signInCoversAccount: () => false,
      readsUsage: () => true,
      offeredNoMore: () => {},
      readUsage: () =>
        Effect.suspend(() => {
          calls.reads += 1;
          const usage = read();
          return usage === "fail"
            ? Effect.fail(new UsageReadFailed({ cause: new Error("down") }))
            : delayMs > 0
              ? Effect.succeed(usage).pipe(Effect.delay(delayMs))
              : Effect.succeed(usage);
        }),
      held: (agentIds) =>
        Effect.sync(() => {
          calls.held.push([...agentIds]);
        }),
      released: () => Effect.void,
    },
  });
  gates.push(gate);
  return { gate, calls };
}

const room = (gate: UsageLimitGate, agentId: string) => Effect.runPromise(gate.roomShort(agentId));

describe("the room check before a turn", () => {
  const cc = (id: string): FakeAgent => ({
    id,
    provider: "commandcode",
    model: "commandcode/deepseek/deepseek-v4.1-flash",
  });

  it("starts the turn while the plan has room", async () => {
    const { gate, calls } = setup([cc("a")], () => weekly(60));
    expect(await room(gate, "a")).toBe(false);
    expect(gate.mayDrain("a")).toBe(true);
    expect(calls.held).toEqual([]);
  });

  it("marks the model limited for every agent on it once a window reaches the mark", async () => {
    const resetsAt = future();
    const { gate, calls } = setup([cc("a"), cc("b")], () => weekly(97.5, resetsAt));
    expect(await room(gate, "a")).toBe(true);
    expect(gate.mayDrain("a")).toBe(false);
    expect(gate.mayDrain("b")).toBe(false);
    expect(calls.held).toEqual([["a", "b"]]);
    expect(gate.limitedAgents()).toEqual([
      { agentId: "a", resetsAt },
      { agentId: "b", resetsAt },
    ]);
  });

  it("does not read again for a model already held", async () => {
    const { gate, calls } = setup([cc("a"), cc("b")], () => weekly(100));
    await room(gate, "a");
    const reads = calls.reads;
    expect(await room(gate, "b")).toBe(false);
    expect(calls.reads).toBe(reads);
  });

  it("never holds a turn when the reading fails or is empty", async () => {
    const failed = setup([cc("a")], () => "fail");
    expect(await room(failed.gate, "a")).toBe(false);
    const empty = setup([cc("a")], () => ({ limits: [] }));
    expect(await room(empty.gate, "a")).toBe(false);
    const missing = setup([cc("a")], () => null);
    expect(await room(missing.gate, "a")).toBe(false);
  });

  it("waits for a plan reading slowed by a 12-second name lookup", async () => {
    vi.useFakeTimers();
    try {
      const { gate } = setup([cc("a")], () => weekly(98), 12_000);
      const short = room(gate, "a");
      await vi.advanceTimersByTimeAsync(13_000);
      expect(await short).toBe(true);
      expect(gate.mayDrain("a")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts the turn when a plan reading never answers", async () => {
    vi.useFakeTimers();
    try {
      const { gate } = setup([cc("a")], () => weekly(98), 120_000);
      const short = room(gate, "a");
      await vi.advanceTimersByTimeAsync(26_000);
      expect(await short).toBe(false);
      expect(gate.mayDrain("a")).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads a plan at most once every two minutes", async () => {
    const { gate, calls } = setup([cc("a"), cc("b")], () => weekly(50));
    await room(gate, "a");
    await room(gate, "b");
    await room(gate, "a");
    expect(calls.reads).toBe(1);
  });

  it("treats a window whose reset time has passed as empty", async () => {
    const { gate } = setup([cc("a")], () => weekly(100, Math.floor(Date.now() / 1_000) - 60));
    expect(await room(gate, "a")).toBe(false);
  });

  it("skips providers OpenBot cannot read", async () => {
    const { gate, calls } = setup([{ id: "a", provider: "deepseek", model: "deepseek-chat" }], () => weekly(100));
    expect(await room(gate, "a")).toBe(false);
    expect(calls.reads).toBe(0);
  });

  it("checks the Antigravity quota group of the agent's own model", async () => {
    const usage: AccountUsage = {
      limits: [
        {
          id: "antigravity",
          primary: null,
          secondary: null,
          groups: [
            {
              name: "Hydrogen",
              models: ["gemini-4-hydrogen"],
              primary: { usedPercent: 99, windowDurationMins: 300, resetsAt: future() },
              secondary: { usedPercent: 40, windowDurationMins: 10_080, resetsAt: future() },
            },
            {
              name: "Flash",
              models: ["gemini-4-flash"],
              primary: { usedPercent: 5, windowDurationMins: 300, resetsAt: future() },
              secondary: null,
            },
          ],
        },
      ],
    };
    const { gate } = setup(
      [
        { id: "h", provider: "antigravity", model: "gemini-4-hydrogen" },
        { id: "f", provider: "antigravity", model: "gemini-4-flash" },
      ],
      () => usage,
    );
    expect(await room(gate, "f")).toBe(false);
    expect(await room(gate, "h")).toBe(true);
  });

  it("keeps a spent window spent from the mark, so moved agents do not come back early", async () => {
    const reading = { value: weekly(98) };
    const { gate } = setup([cc("a")], () => reading.value);
    expect(await Effect.runPromise(gate.spentWindowReset("a"))).not.toBeNull();
    reading.value = weekly(90);
    expect(await Effect.runPromise(gate.spentWindowReset("a"))).toBeNull();
  });

  it("keeps the fleet held when a turn already running on the full plan finishes", async () => {
    const { gate } = setup([cc("a"), cc("b")], () => weekly(98));
    expect(await room(gate, "a")).toBe(true);
    await Effect.runPromise(gate.completed("b"));
    expect(gate.mayDrain("a")).toBe(false);
    expect(gate.mayDrain("b")).toBe(false);
  });

  it("releases the hold when a finished turn's plan reads below the mark again", async () => {
    const reading = { value: weekly(98) };
    const { gate } = setup([cc("a"), cc("b")], () => reading.value);
    expect(await room(gate, "a")).toBe(true);
    reading.value = weekly(40);
    await new Promise((done) => setTimeout(done, 0));
    const later = Date.now() + 3 * 60_000;
    const realNow = Date.now;
    Date.now = () => later;
    try {
      await Effect.runPromise(gate.completed("b"));
    } finally {
      Date.now = realNow;
    }
    expect(gate.mayDrain("a")).toBe(true);
  });

  it("still releases a real limit at once when the plan cannot be read", async () => {
    const reading: { value: AccountUsage | null | "fail" } = { value: weekly(98) };
    const { gate } = setup([cc("a")], () => reading.value);
    expect(await room(gate, "a")).toBe(true);
    reading.value = "fail";
    const later = Date.now() + 3 * 60_000;
    const realNow = Date.now;
    Date.now = () => later;
    try {
      await Effect.runPromise(gate.completed("a"));
    } finally {
      Date.now = realNow;
    }
    expect(gate.mayDrain("a")).toBe(true);
  });

  it("takes the mark from OPENBOT_PLAN_ROOM_PERCENT within 50-100", () => {
    expect(planRoomPercent({})).toBe(97);
    expect(planRoomPercent({ OPENBOT_PLAN_ROOM_PERCENT: "90" })).toBe(90);
    expect(planRoomPercent({ OPENBOT_PLAN_ROOM_PERCENT: "10" })).toBe(50);
    expect(planRoomPercent({ OPENBOT_PLAN_ROOM_PERCENT: "120" })).toBe(100);
    expect(planRoomPercent({ OPENBOT_PLAN_ROOM_PERCENT: "lots" })).toBe(97);
    expect(planRoomPercent({ OPENBOT_PLAN_ROOM_PERCENT: " " })).toBe(97);
  });
});
