// @vitest-environment node
import type { McpServerConfig } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import {
  MCP_AGENT_IDENTITY_ENV,
  mcpLaunchEnvironment,
  usableMcpServer,
  withAgentIdentity,
} from "./mcp-provider-shapes";

function stdio(env: McpServerConfig["env"]): McpServerConfig {
  return {
    id: "mcp-test",
    name: "matter-desk",
    transport: "stdio",
    enabled: true,
    command: process.execPath,
    args: ["server.py"],
    env,
    envPassthrough: [],
    workingDirectory: "",
    url: "",
    headers: [],
  };
}

const AGENT = "agent-d1574671-f668-4111-9cf7-2afaa21c0756";

describe("withAgentIdentity", () => {
  it("fills a declared identity variable with the calling agent's id", () => {
    const config = stdio([
      { key: "PYTHONIOENCODING", value: "utf-8" },
      { key: MCP_AGENT_IDENTITY_ENV, value: "" },
    ]);
    expect(withAgentIdentity(config, AGENT).env).toEqual([
      { key: "PYTHONIOENCODING", value: "utf-8" },
      { key: MCP_AGENT_IDENTITY_ENV, value: AGENT },
    ]);
  });

  it("replaces a value stored in the registration, so a registration cannot pick an identity", () => {
    const config = stdio([{ key: MCP_AGENT_IDENTITY_ENV, value: "agent-someone-else" }]);
    expect(withAgentIdentity(config, AGENT).env).toEqual([{ key: MCP_AGENT_IDENTITY_ENV, value: AGENT }]);
  });

  it("leaves servers that do not declare the variable, and launches without an agent, unchanged", () => {
    const plain = stdio([{ key: "A", value: "1" }]);
    expect(withAgentIdentity(plain, AGENT)).toBe(plain);
    const declared = stdio([{ key: MCP_AGENT_IDENTITY_ENV, value: "" }]);
    expect(withAgentIdentity(declared, null)).toBe(declared);
  });
});

describe("usableMcpServer", () => {
  it("launches a declaring stdio server with the agent's id in its environment", async () => {
    const config = stdio([{ key: MCP_AGENT_IDENTITY_ENV, value: "" }]);
    const usable = await Effect.runPromise(usableMcpServer(config, undefined, undefined, AGENT));
    expect(usable.error).toBeUndefined();
    expect(mcpLaunchEnvironment(usable)[MCP_AGENT_IDENTITY_ENV]).toBe(AGENT);
    expect(config.env[0]?.value).toBe("");
  });
});
