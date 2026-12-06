import { describe, expect, it } from "vitest";
import { cellValue } from "../agent-data/agent-database-host";
import { AGENT_QUERY_LIMITS } from "../agent-data/agent-database-protocol";
import { readResult } from "./data-tools";

describe("query_data answer", () => {
  it("adds no note to a whole answer", () => {
    const result = { columns: ["id", "body"], rows: [[1, "short"]], truncated: false };
    expect(readResult(result)).toEqual(result);
  });

  it("gives the real row count when the answer stops early", () => {
    const rows = [
      [1, "a"],
      [2, "b"],
    ];
    expect(readResult({ columns: ["id", "body"], rows, truncated: true })).toMatchObject({
      note: expect.stringContaining("stops at the first 2 rows"),
    });
  });

  it("tells how to read the rest of a cut value", () => {
    const cut = `${"x".repeat(500)}…`;
    const answer = readResult({ columns: ["body"], rows: [[cut]], truncated: false });
    expect(answer).toMatchObject({ note: expect.stringContaining("substr(column, 501, 500)") });
    expect(readResult({ columns: ["body"], rows: [["ends with …"]], truncated: false })).not.toHaveProperty("note");
  });

  it("cuts a value at characters, as SQLite substr counts them", () => {
    const text = `${"😀".repeat(10)}${"x".repeat(600)}`;
    const cut = cellValue(text, AGENT_QUERY_LIMITS.maxCellChars);
    expect(cut).toBe(`${Array.from(text).slice(0, 500).join("")}…`);
    expect(readResult({ columns: ["body"], rows: [[cut]], truncated: false })).toHaveProperty("note");
    expect(cellValue("x".repeat(500), AGENT_QUERY_LIMITS.maxCellChars)).toBe("x".repeat(500));
  });
});
