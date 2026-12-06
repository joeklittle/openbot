import { describe, expect, it } from "vitest";
import type { DynamicToolCallParams } from "../protocol";
import {
  browserToolsPrimer,
  discoverTools,
  emptyToolSchemasGiven,
  rememberToolSchemasGiven,
  SCHEMA_GIVEN_EARLIER_NOTE,
} from "./tool-catalog";

function call(tool: "tool_search" | "tool_describe", args: { query?: string; name?: string }): DynamicToolCallParams {
  return { threadId: "thread-1", turnId: "turn-1", callId: "call-1", namespace: "openbot", tool, arguments: args };
}

const search = call("tool_search", { query: "browser snapshot" });

function schemaNames(result: { tools: readonly object[] }): string[] {
  return result.tools.flatMap((tool) => ("inputSchema" in tool && "name" in tool ? [String(tool.name)] : []));
}

describe("discoverTools schema memory", () => {
  it("gives full schemas and guidance on the first search", () => {
    const result = discoverTools(search, "codex", emptyToolSchemasGiven());
    expect(schemaNames(result)).toContain("openbot_browser.snapshot");
    expect(schemaNames(result)).toContain("openbot_browser.run_script");
    expect(result.guidance?.length ?? 0).toBeGreaterThan(0);
  });

  it("gives a short entry for a schema and no guidance that the thread already got", () => {
    const given = emptyToolSchemasGiven();
    const first = discoverTools(search, "codex", given);
    rememberToolSchemasGiven(given, first);
    const repeat = discoverTools(search, "codex", given);
    expect(schemaNames(repeat)).toEqual([]);
    const snapshot = repeat.tools.find((tool) => tool.name === "openbot_browser.snapshot");
    expect(snapshot).toMatchObject({ schema: SCHEMA_GIVEN_EARLIER_NOTE });
    expect(snapshot?.description.length).toBeLessThanOrEqual(180);
    expect(repeat.guidance).toBeUndefined();
    expect(JSON.stringify(repeat).length).toBeLessThan(JSON.stringify(first).length / 2);
  });

  it("still gives the schema of a new strong match", () => {
    const given = emptyToolSchemasGiven();
    rememberToolSchemasGiven(given, discoverTools(search, "codex", given));
    const other = discoverTools(call("tool_search", { query: "browser navigate" }), "codex", given);
    expect(schemaNames(other)).toContain("openbot_browser.navigate");
  });

  it("counts the browser primer as given", () => {
    const given = emptyToolSchemasGiven();
    rememberToolSchemasGiven(given, browserToolsPrimer());
    expect(schemaNames(discoverTools(search, "codex", given))).not.toContain("openbot_browser.snapshot");
  });

  it("always gives the full result for tool_describe", () => {
    const given = emptyToolSchemasGiven();
    rememberToolSchemasGiven(given, discoverTools(search, "codex", given));
    const described = discoverTools(call("tool_describe", { name: "openbot_browser.snapshot" }), "codex", given);
    expect(schemaNames(described)).toEqual(["openbot_browser.snapshot"]);
    expect(described.guidance?.length ?? 0).toBeGreaterThan(0);
  });

  it("gives the full result again after the memory is reset", () => {
    const given = emptyToolSchemasGiven();
    const first = discoverTools(search, "codex", given);
    rememberToolSchemasGiven(given, first);
    expect(discoverTools(search, "codex", emptyToolSchemasGiven())).toEqual(first);
  });
});
