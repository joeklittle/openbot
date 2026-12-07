import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Per-session MCP settings files for agents that read their servers from a file (Cline).
 * A file holds the session's local MCP URLs and bearer tokens, which work only while this
 * OpenBot process runs. Files are removed with their session and on a normal exit; files an
 * earlier OpenBot run left behind (a crash) are swept before the first new file is written.
 */
export class AcpMcpSettingsFiles {
  readonly #dir: string;
  readonly #own = new Set<string>();
  #prepared = false;

  constructor(dir = join(tmpdir(), "openbot-acp-mcp")) {
    this.#dir = dir;
  }

  /** A fresh path for one session; nothing is written yet. */
  newPath(id: string): string {
    return join(this.#dir, `${id}.json`);
  }

  write(path: string, content: string): void {
    this.#prepare();
    this.#own.add(path);
    writeFileSync(path, content, { encoding: "utf8", mode: 0o600 });
  }

  remove(path: string): void {
    this.#own.delete(path);
    rmSync(path, { force: true });
  }

  #prepare(): void {
    mkdirSync(this.#dir, { recursive: true, mode: 0o700 });
    if (this.#prepared) return;
    this.#prepared = true;
    for (const name of readdirSync(this.#dir)) {
      const path = join(this.#dir, name);
      if (!this.#own.has(path)) rmSync(path, { force: true, recursive: true });
    }
    process.once("exit", () => {
      for (const path of this.#own) rmSync(path, { force: true });
    });
  }
}

export const acpMcpSettingsFiles = new AcpMcpSettingsFiles();
