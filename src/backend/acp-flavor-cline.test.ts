import { describe, expect, test } from "vitest";
import { CLINE_ACP_FLAVOR, clineMcpSettings } from "./acp-flavor";

describe("Cline MCP settings file", () => {
  test("Cline runs one process per session and reads its servers from a per-session file", () => {
    expect(CLINE_ACP_FLAVOR.sessionProcesses).toBe(true);
    expect(CLINE_ACP_FLAVOR.relayStdioMcpServers).toBe(true);
    expect(CLINE_ACP_FLAVOR.mcpSettingsFile?.env).toBe("CLINE_MCP_SETTINGS_PATH");
  });

  test("http and stdio servers take Cline's transport shape", () => {
    const text = clineMcpSettings([
      {
        type: "http",
        name: "openbot",
        url: "http://127.0.0.1:5000/mcp",
        headers: [{ name: "Authorization", value: "Bearer x" }],
      },
      {
        name: "tool",
        command: "python",
        args: ["serve"],
        env: [{ name: "OPENBOT_M365_AGENT_ID", value: "agent-1" }],
        cwd: "C:/w",
      },
    ]);
    expect(JSON.parse(text)).toEqual({
      mcpServers: {
        openbot: {
          transport: {
            type: "streamableHttp",
            url: "http://127.0.0.1:5000/mcp",
            headers: { Authorization: "Bearer x" },
          },
        },
        tool: {
          transport: {
            type: "stdio",
            command: "python",
            args: ["serve"],
            cwd: "C:/w",
            env: { OPENBOT_M365_AGENT_ID: "agent-1" },
          },
        },
      },
    });
  });
});
