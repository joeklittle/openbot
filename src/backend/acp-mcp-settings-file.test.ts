import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AcpMcpSettingsFiles } from "./acp-mcp-settings-file";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const folder = () => {
  const root = mkdtempSync(join(tmpdir(), "acp-mcp-settings-test-"));
  roots.push(root);
  return join(root, "openbot-acp-mcp");
};

describe("AcpMcpSettingsFiles", () => {
  it("sweeps files an earlier run left behind before writing the first new one", () => {
    const dir = folder();
    mkdirSync(dir, { recursive: true });
    const stale = join(dir, "old-session.json");
    writeFileSync(stale, "{}");
    const files = new AcpMcpSettingsFiles(dir);
    const path = files.newPath("new-session");
    files.write(path, '{"mcpServers":{}}');
    expect(existsSync(stale)).toBe(false);
    expect(readFileSync(path, "utf8")).toBe('{"mcpServers":{}}');
  });

  it("keeps this run's files on later writes and removes a file with its session", () => {
    const files = new AcpMcpSettingsFiles(folder());
    const first = files.newPath("one");
    const second = files.newPath("two");
    files.write(first, "{}");
    files.write(second, "{}");
    expect(existsSync(first)).toBe(true);
    files.remove(first);
    expect(existsSync(first)).toBe(false);
    expect(existsSync(second)).toBe(true);
  });
});
