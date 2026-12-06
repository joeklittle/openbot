import { describe, expect, it } from "vitest";
import {
  codexRereadsInstructionsFile,
  fingerprintInstructionsText,
  type PromptInstructionsFile,
} from "./workspace-instructions";

function file(readByCli: boolean): PromptInstructionsFile {
  return { fileName: "AGENTS.md", text: "Rule: reply in French.", truncated: false, readByCli };
}

describe("instructions text in the Codex tool fingerprint", () => {
  it("leaves out a file that the CLI reads by itself", () => {
    const found = file(true);
    expect(fingerprintInstructionsText({ found, file: null })).toBeNull();
  });

  it("keeps a file that OpenBot sends in the instructions", () => {
    const found = file(false);
    expect(fingerprintInstructionsText({ found, file: found })).toBe("Rule: reply in French.");
  });

  it("gives the earlier form for a session that started before the change", () => {
    const found = file(true);
    expect(fingerprintInstructionsText({ found, file: null }, true)).toBe("Rule: reply in French.");
    expect(fingerprintInstructionsText({ found: null, file: null }, true)).toBeNull();
  });

  it("keeps the file text for a Codex that is not known to read the file again on each turn", () => {
    expect(codexRereadsInstructionsFile("0.167.0-alpha.3.2")).toBe(true);
    expect(codexRereadsInstructionsFile("0.170.1")).toBe(true);
    expect(codexRereadsInstructionsFile("0.160.1")).toBe(false);
    expect(codexRereadsInstructionsFile(null)).toBe(false);
  });
});
