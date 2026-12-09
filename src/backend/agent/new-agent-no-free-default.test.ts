import type { AgentModelOption } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { creationModel, startingChoice, startingModel } from "./model-choice";
import { requestedToolModel } from "./model-tools";

// OpenCode lists its recommended free models first, and OpenCode has no default model. So an agent
// created with only "opencode" (from the app, a tool call or the OpenCode preference with no model)
// started on the first free model. Unnamed choices now skip free models; naming one still works.
describe("an OpenCode model nobody named", () => {
  const option = (provider: "opencode" | "claude", id: string, name: string): AgentModelOption => ({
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
  const listed = [beamFree, bigPickle, deepseek];
  const unnamed = { provider: "opencode", model: null } as const;

  it("starts a new agent on the first paid model, past the free ones", () => {
    expect(startingModel("opencode", listed, unnamed)?.id).toBe(deepseek.id);
    expect(creationModel({ provider: "opencode" }, listed)?.model.id).toBe(deepseek.id);
    expect(requestedToolModel({ provider: "opencode" }, listed, [])?.id).toBe(deepseek.id);
  });

  it("does not fall back to a free model when no paid one is listed", () => {
    expect(startingModel("opencode", [beamFree, bigPickle], unnamed)).toBeNull();
    expect(() => creationModel({ provider: "opencode" }, [beamFree, bigPickle])).toThrow();
    expect(requestedToolModel({ provider: "opencode" }, [beamFree, bigPickle], [])).toBeNull();
  });

  it("moves on to another provider rather than a free OpenCode model", () => {
    const choice = startingChoice([beamFree, bigPickle, opus], unnamed, {
      developmentDefaults: false,
      providerAvailable: () => true,
    });
    expect(choice?.model.id).toBe(opus.id);
  });

  it("still uses a free model that was named", () => {
    expect(startingModel("opencode", listed, { provider: "opencode", model: beamFree.id })?.id).toBe(beamFree.id);
    expect(creationModel({ provider: "opencode", model: beamFree.id }, listed)?.model.id).toBe(beamFree.id);
    expect(requestedToolModel({ provider: "opencode", model: beamFree.id }, listed, [])?.id).toBe(beamFree.id);
  });
});
