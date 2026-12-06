import type { CauseCode } from "@openbot/telemetry";
import { describe, expect, it } from "vitest";
import { CONTINUE_CAUSES, FAILOVER_CAUSES } from "./turn-lifecycle";

// A turn that already ran tools only moves to the next backup model when its cause is in
// CONTINUE_CAUSES. Any failover cause missing from that set left the agent idle mid-task.
describe("handing work in progress to the next backup model", () => {
  it("continues on the backup for every failover cause except usage_limit, which has its own path", () => {
    for (const cause of FAILOVER_CAUSES) expect(CONTINUE_CAUSES.has(cause), cause).toBe(cause !== "usage_limit");
  });

  it("fails over and continues when the provider CLI exits", () => {
    expect(FAILOVER_CAUSES.has("provider_exited")).toBe(true);
    expect(CONTINUE_CAUSES.has("provider_exited")).toBe(true);
  });

  it.each<CauseCode>(["content_blocked", "permission", "context_too_long", "turn_limit", "cancelled", "unknown"])(
    "never moves %s to a backup",
    (cause) => {
      expect(FAILOVER_CAUSES.has(cause)).toBe(false);
      expect(CONTINUE_CAUSES.has(cause)).toBe(false);
    },
  );
});
