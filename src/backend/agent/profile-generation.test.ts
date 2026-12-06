import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import type { ResponseDecoder } from "../protocol";
import { toollessConfig } from "./profile-generation";

const LEAN_KEYS = {
  "skills.include_instructions": false,
  include_permissions_instructions: false,
  include_environment_context: false,
  include_collaboration_mode_instructions: false,
  "tools.update_plan.enabled": false,
  "tools.experimental_request_user_input.enabled": false,
};

const codex = {
  provider: "codex" as const,
  request: <T>(_method: string, _params: unknown, decoder: ResponseDecoder<T>) =>
    Effect.succeed(decoder({ config: { mcp_servers: { docs: { command: "docs" } } } })),
};

describe("toollessConfig", () => {
  it("drops the unused Codex prompt sections and the plan tool in text mode", async () => {
    const config = await Effect.runPromise(toollessConfig(codex, "text"));
    expect(config).toMatchObject({ ...LEAN_KEYS, web_search: "disabled", mcp_servers: { docs: { enabled: false } } });
  });

  it("keeps the same sections out in web search mode", async () => {
    const config = await Effect.runPromise(toollessConfig(codex, "webSearch"));
    expect(config).toMatchObject({ ...LEAN_KEYS, web_search: "live" });
  });

  it("does not change media mode", async () => {
    const config = await Effect.runPromise(toollessConfig(codex, "media"));
    expect(config).not.toHaveProperty("include_environment_context");
  });
});
