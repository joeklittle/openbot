import type { AgentModelOption, AgentSummary, UpdateAgentInput } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import type { AgentStore } from "../agent-store";
import type { MailboxStore } from "../mailbox-store";
import type { ConversationRuntime } from "./conversation-runtime";
import { CustomEndpoints, type CustomEndpointsHooks } from "./custom-endpoints";
import type { ProviderRuntime } from "./provider-runtime";

// When OpenCode stopped listing an agent's model (two confirmed starts in a row), OpenBot moved the
// agent to the first model in OpenCode's list, and that list puts the free models first. A paid agent
// must never land on a free endpoint that way; a backup the user chose still applies.
describe("moving an agent off a model OpenCode no longer lists", () => {
  const option = (id: string, name: string): AgentModelOption => ({
    provider: "opencode",
    id,
    name,
    description: "",
    defaultReasoningEffort: "max",
    supportedReasoningEfforts: ["max"],
  });
  const beamFree = option("opencode/beam-free", "Beam Free");
  const bigPickle = option("opencode/big-pickle", "Big Pickle");
  const glm = option("opencode-go/glm-5", "GLM 5");

  function moveOff(agentModel: string, listed: AgentModelOption[], backup: UpdateAgentInput | null = null) {
    const agent: Partial<AgentSummary> = {
      id: "agent-1",
      provider: "opencode",
      model: agentModel,
      reasoningEffort: "max",
    };
    if (!stands<AgentSummary>(agent)) throw new Error("unreachable");
    const store: Partial<AgentStore> = { list: () => [agent] };
    const providers: Partial<ProviderRuntime> = {
      listModels: () => listed,
      hasProviderAccount: () => false,
      listedAccountModels: () => null,
    };
    const mailbox: Partial<MailboxStore> = {};
    const conversation: Partial<ConversationRuntime> = {};
    if (
      !stands<AgentStore>(store) ||
      !stands<ProviderRuntime>(providers) ||
      !stands<MailboxStore>(mailbox) ||
      !stands<ConversationRuntime>(conversation)
    )
      throw new Error("unreachable");
    const applied: UpdateAgentInput[] = [];
    const hooks: CustomEndpointsHooks = {
      applyAgentUpdate: (input) => {
        applied.push(input);
        return Effect.succeed(agent);
      },
      moveOffRemovedModel: (input) => {
        applied.push(input);
        return Effect.succeed(agent);
      },
      queueAgentUpdate: () => Effect.succeed(agent),
      endpointHarness: () => null,
      savedEndpoints: () => new Map(),
      modelsChanged: () => undefined,
      stopProfileClients: () => Effect.void,
      emitError: () => undefined,
      removedModelBackup: () => backup,
      noteModelRemoved: () => undefined,
      providerAvailable: () => true,
      preference: () => ({ provider: "opencode", model: null }),
      offersNoMore: () => false,
    };
    const endpoints = new CustomEndpoints({ store, mailbox, conversation, providers, hooks });
    Effect.runSync(endpoints.moveAgentsOffUnlistedModels("opencode"));
    return applied.map((input) => input.model);
  }

  it("moves a paid agent to the first paid model, past the free ones listed first", () => {
    expect(moveOff("opencode-go/deepseek-v4.1-flash", [beamFree, bigPickle, glm])).toEqual(["opencode-go/glm-5"]);
  });

  it("keeps a paid agent on its model when only free models are listed", () => {
    expect(moveOff("opencode-go/deepseek-v4.1-flash", [beamFree, bigPickle])).toEqual([]);
  });

  it("still uses the backup the user chose", () => {
    const backup: UpdateAgentInput = {
      agentId: "agent-1",
      provider: "mistral",
      model: "deepseek-v4-1-flash-1017",
      reasoningEffort: "max",
    };
    expect(moveOff("opencode-go/deepseek-v4.1-flash", [beamFree, bigPickle], backup)).toEqual([
      "deepseek-v4-1-flash-1017",
    ]);
  });

  it("may move an agent from one free model to another", () => {
    expect(moveOff("opencode/old-free", [beamFree, glm])).toEqual(["opencode/beam-free"]);
  });
});

// The move path reads only a few members of each dependency; these stand in for the rest.
function stands<T>(value: Partial<T>): value is T {
  return value !== null;
}
