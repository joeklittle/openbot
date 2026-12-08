import type { AgentModelOption } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import type { AgentClient, AgentProvider } from "./../agent-client";
import { providerFailure } from "../provider-client-effects";
import { ModelCatalog } from "./model-catalog";
import { modelsAfterOpenCodeDiscoveryFailure, OPENCODE_FREE_MODEL_FALLBACKS } from "./provider-models";

// A failed OpenCode model listing used to fill the catalog with twelve hard-coded free models
// whenever OpenBot had no earlier list, which is every app start until a listing works.
describe("OpenCode model discovery failure", () => {
  const paid: AgentModelOption = {
    provider: "opencode",
    id: "opencode-go/deepseek-v4.1-flash",
    name: "DeepSeek V4.1 Flash",
    description: "",
    defaultReasoningEffort: "max",
    supportedReasoningEfforts: ["max"],
  };
  const freeIds = new Set(OPENCODE_FREE_MODEL_FALLBACKS.map((model) => model.id));

  it("offers no models when there is no earlier list", () => {
    expect(modelsAfterOpenCodeDiscoveryFailure([])).toEqual([]);
  });

  it("keeps the last list OpenCode gave", () => {
    expect(modelsAfterOpenCodeDiscoveryFailure([paid])).toEqual([paid]);
  });

  it("leaves no free fallback model in the catalog after a failed first listing", async () => {
    const stub: Pick<AgentClient, "provider" | "request"> = {
      provider: "opencode",
      request: () => Effect.fail(providerFailure(new Error("OpenCode did not answer model/list."))),
    };
    if (!isListingClient(stub)) throw new Error("The stub client is not an OpenCode client.");
    const failing = stub;
    const errors: AgentProvider[] = [];
    const catalog = new ModelCatalog({
      client: (provider) => (provider === "opencode" ? failing : undefined),
      isSignedOut: () => false,
      requestTimeoutMs: 1_000,
      recordProviderError: (provider) => errors.push(provider),
      startSettingsChanged: () => Effect.void,
    });

    const result = await Effect.runPromise(catalog.refresh());

    const opencode = catalog.list().filter((model) => model.provider === "opencode");
    expect(opencode).toEqual([]);
    expect(catalog.list().some((model) => freeIds.has(model.id))).toBe(false);
    expect(result.fresh.has("opencode")).toBe(false);
    expect(result.failed.has("opencode")).toBe(true);
    expect(errors).toContain("opencode");
  });
});

// The catalog only reads `provider` and calls `request` while it lists models.
function isListingClient(client: Pick<AgentClient, "provider" | "request">): client is AgentClient {
  return client.provider === "opencode";
}
