import type { ClientAgentModelOption } from "@openbot/contracts/ipc";
import { resolveCreationModel } from "@openbot/ui/features/agents/agent-creation-model";
import { describe, expect, it } from "vitest";

// The app's new-agent screens pre-select a model of their own before asking the backend. With
// OpenCode preferred and no model named, that was the first listed one, which is a free model.
describe("the new-agent screen's starting model", () => {
  const option = (provider: "opencode" | "claude", id: string, name: string): ClientAgentModelOption => ({
    provider,
    id,
    name,
    description: "",
    defaultReasoningEffort: "high",
    supportedReasoningEfforts: ["high"],
  });
  const beamFree = option("opencode", "opencode/beam-free", "Beam Free");
  const bigPickle = option("opencode", "opencode/big-pickle", "Big Pickle");
  const deepseek = option("opencode", "opencode-go/deepseek-v4.1-flash", "DeepSeek V4.1 Flash");
  const opus = option("claude", "claude-opus-5-5", "Claude Opus 5.5");
  const opencode = { preferredProvider: "opencode", preferredModel: null } as const;

  it("skips the free models OpenCode lists first", () => {
    expect(resolveCreationModel(opencode, [beamFree, bigPickle, deepseek, opus], null)?.model).toBe(deepseek.id);
  });

  it("moves on to another provider when OpenCode lists only free models", () => {
    expect(resolveCreationModel(opencode, [beamFree, bigPickle, opus], null)?.model).toBe(opus.id);
  });

  it("keeps a free model the preference names", () => {
    const named = { preferredProvider: "opencode", preferredModel: beamFree.id } as const;
    expect(resolveCreationModel(named, [beamFree, deepseek], null)?.model).toBe(beamFree.id);
  });
});
