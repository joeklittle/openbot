import { describe, expect, it } from "vitest";
import { CODEX_FEATURES_CONFIG } from "./thread-lifecycle";

describe("Codex main session config", () => {
  it("turns off Codex's own memories, because OpenBot keeps the agent's memory", () => {
    expect(CODEX_FEATURES_CONFIG["features.memories"]).toBe(false);
  });
});
