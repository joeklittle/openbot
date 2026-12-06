import { describe, expect, it } from "vitest";
import { compactionShare, fillsContext } from "./context-compaction";

describe("compactionShare", () => {
  it("keeps the share for sessions that do not rotate", () => {
    expect(compactionShare(1_000_000, false)).toBe(0.8);
    expect(compactionShare(200_000, false)).toBe(0.8);
  });

  it("rotates large windows at 200K tokens", () => {
    expect(compactionShare(1_000_000, true)).toBe(0.2);
    expect(compactionShare(200_000, true)).toBe(0.8);
    expect(compactionShare(0, true)).toBe(0.8);
  });
});

describe("fillsContext", () => {
  it("rotates a handoff session with a large window at 200K tokens", () => {
    expect(fillsContext(199_000, 1_000_000, true)).toBe(false);
    expect(fillsContext(200_000, 1_000_000, true)).toBe(true);
  });

  it("keeps the 80 percent trigger for in-session compaction", () => {
    expect(fillsContext(500_000, 1_000_000, false)).toBe(false);
    expect(fillsContext(800_000, 1_000_000, false)).toBe(true);
  });

  it("keeps the 80 percent trigger for a handoff session with a small window", () => {
    expect(fillsContext(150_000, 200_000, true)).toBe(false);
    expect(fillsContext(160_000, 200_000, true)).toBe(true);
  });

  it("does not fill a window of unknown size", () => {
    expect(fillsContext(500_000, 0, true)).toBe(false);
  });
});
